import React, { useEffect, useState } from 'react'
import Api from '../../auth/Api'
import { useDraftState } from './useDraftState'
import ClearDraftButton from './ClearDraftButton'
import MultiSelect from '../../components/dropdown/MultiSelect'
import { fetchAllPvModules, fetchTableConfigurations } from './megaProjectApi'

const INITIAL_FORM_DATA = {
  name: '',
  capacity: '',
  client: '',
  consultant: '',
  epc: '',
  table_configuration: [],
  plant_capacity_ac: '',
  plant_capacity_dc: '',
  pv_module_datasheet: '',
  site_location: '',
  tilt_angle: '',
  total_modules: '',
  mms_weight_per_mwp: '',
  total_mms_weight: '',
}

const MegaProjectCreate = () => {
  const [formData, setFormData] = useDraftState('mega-project-create:form', INITIAL_FORM_DATA)
  const [loading, setLoading] = useState(false)
  const [tableConfigurations, setTableConfigurations] = useState([])
  const [loadingTableConfigurations, setLoadingTableConfigurations] = useState(true)
  const [tableConfigurationError, setTableConfigurationError] = useState('')
  const [pvModules, setPvModules] = useState([])
  const [loadingPvModules, setLoadingPvModules] = useState(true)
  const [pvModuleError, setPvModuleError] = useState('')
  const [tableConfigurationQuantities, setTableConfigurationQuantities] = useDraftState(
    'mega-project-create:table-config-qty',
    {}
  )
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    const loadTableConfigurations = async () => {
      try {
        setTableConfigurations(await fetchTableConfigurations())
      } catch (requestError) {
        setTableConfigurationError(
          requestError.response?.data?.message ||
            requestError.message ||
            'Failed to load table configurations'
        )
      } finally {
        setLoadingTableConfigurations(false)
      }
    }

    loadTableConfigurations()
  }, [])

  useEffect(() => {
    const fetchPvModules = async () => {
      try {
        const modules = await fetchAllPvModules()

        setPvModules(
          modules
            .filter((pvModule) => pvModule?.name)
            .map((pvModule) => ({
              id: pvModule.id,
              label: [pvModule.name, pvModule.watt].filter(Boolean).join(' - '),
            }))
        )
      } catch (requestError) {
        setPvModuleError(
          requestError.response?.data?.message ||
            requestError.message ||
            'Failed to load PV modules'
        )
      } finally {
        setLoadingPvModules(false)
      }
    }

    fetchPvModules()
  }, [])

  const handleChange = (event) => {
    const { name, value } = event.target
    setFormData((current) => ({ ...current, [name]: value }))
  }

  const hasDraft =
    Object.values(formData).some((value) =>
      Array.isArray(value) ? value.length > 0 : String(value ?? '').trim() !== ''
    ) || Object.keys(tableConfigurationQuantities).length > 0

  const clearDraft = () => {
    setFormData(INITIAL_FORM_DATA)
    setTableConfigurationQuantities({})
    setError('')
    setMessage('')
  }

  const handleSubmit = async (event) => {
    event.preventDefault()

    const payload = Object.fromEntries(
      Object.entries(formData).map(([key, value]) => [
        key,
        Array.isArray(value) ? value : value.trim(),
      ])
    )

    const missingField = Object.entries(payload).find(([, value]) =>
      Array.isArray(value) ? value.length === 0 : !value
    )
    if (missingField) {
      setError('All fields are required')
      return
    }

    const invalidQuantity = payload.table_configuration.find((name) => {
      const quantity = Number(tableConfigurationQuantities[name])
      return !Number.isFinite(quantity) || quantity <= 0
    })
    if (invalidQuantity) {
      setError(`Enter a quantity greater than 0 for ${invalidQuantity}`)
      return
    }

    payload.table_configuration = payload.table_configuration.map((name) => ({
      name,
      quantity: Number(tableConfigurationQuantities[name]),
    }))

    setLoading(true)
    setError('')
    setMessage('')

    try {
      const response = await Api.post('/v2/mega-project/create', payload)
      setMessage(response.data?.message || 'Mega project created successfully')
      setFormData(INITIAL_FORM_DATA)
      setTableConfigurationQuantities({})
    } catch (requestError) {
      setError(
        requestError.response?.data?.message ||
          requestError.message ||
          'Failed to create mega project'
      )
      console.error('Error creating mega project:', requestError)
    } finally {
      setLoading(false)
    }
  }

  const fieldClassName =
    'w-full px-3 py-2 border border-ink-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-400/40'

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <form onSubmit={handleSubmit} className="space-y-5">
        {hasDraft && (
          <div className="flex justify-end">
            <ClearDraftButton hasDraft={hasDraft} onClear={clearDraft} disabled={loading} />
          </div>
        )}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="name" className="block text-sm font-medium text-ink-700 mb-1">
              Project Name <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              id="name"
              name="name"
              value={formData.name}
              onChange={handleChange}
              className={fieldClassName}
              required
              disabled={loading}
            />
          </div>

          <div>
            <label htmlFor="capacity" className="block text-sm font-medium text-ink-700 mb-1">
              Capacity <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              id="capacity"
              name="capacity"
              value={formData.capacity}
              onChange={handleChange}
              className={fieldClassName}
              required
              disabled={loading}
            />
          </div>

          <div>
            <label htmlFor="client" className="block text-sm font-medium text-ink-700 mb-1">
              Client <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              id="client"
              name="client"
              value={formData.client}
              onChange={handleChange}
              className={fieldClassName}
              required
              disabled={loading}
            />
          </div>

          <div>
            <label htmlFor="consultant" className="block text-sm font-medium text-ink-700 mb-1">
              Consultant <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              id="consultant"
              name="consultant"
              value={formData.consultant}
              onChange={handleChange}
              className={fieldClassName}
              required
              disabled={loading}
            />
          </div>

          <div>
            <label htmlFor="epc" className="block text-sm font-medium text-ink-700 mb-1">
              EPC <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              id="epc"
              name="epc"
              value={formData.epc}
              onChange={handleChange}
              className={fieldClassName}
              required
              disabled={loading}
            />
          </div>

          <div>
            <MultiSelect
              lists={tableConfigurations}
              selectedValues={formData.table_configuration}
              setSelectedValues={(selectedValues) =>
                setFormData((current) => ({
                  ...current,
                  table_configuration: selectedValues,
                }))
              }
              label="Table Configuration *"
              showSelectedPills={false}
              placeholder="Select table configurations"
              loadingText={
                loadingTableConfigurations
                  ? 'Loading table configurations...'
                  : tableConfigurationError || 'No table configurations available'
              }
            />
            {tableConfigurationError && (
              <p role="alert" className="mt-1 text-sm text-red-600">
                {tableConfigurationError}
              </p>
            )}
          </div>

          {formData.table_configuration.length > 0 && (
            <div className="md:col-span-2">
              <p className="mb-1.5 text-sm font-medium text-ink-700">
                Table Configuration Quantity <span className="text-red-600">*</span>
              </p>
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {formData.table_configuration.map((name, index) => (
                  <li
                    key={name}
                    className="flex items-center gap-2 rounded-lg border border-ink-200 bg-white px-3 py-2 focus-within:border-brand-400"
                  >
                    <label
                      htmlFor={`table_configuration_quantity_${index}`}
                      className="min-w-0 flex-1 truncate text-sm font-semibold text-ink-800"
                      title={name}
                    >
                      {name}
                    </label>
                    <input
                      type="number"
                      id={`table_configuration_quantity_${index}`}
                      min="1"
                      step="1"
                      inputMode="numeric"
                      placeholder="Qty"
                      value={tableConfigurationQuantities[name] ?? ''}
                      onChange={(event) =>
                        setTableConfigurationQuantities((current) => ({
                          ...current,
                          [name]: event.target.value,
                        }))
                      }
                      className="w-24 flex-none rounded-md border border-ink-300 px-2 py-1 text-right text-sm focus:outline-none focus:ring-2 focus:ring-brand-400/40"
                      required
                      disabled={loading}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setFormData((current) => ({
                          ...current,
                          table_configuration: current.table_configuration.filter(
                            (selected) => selected !== name
                          ),
                        }))
                      }
                      className="flex h-6 w-6 flex-none items-center justify-center rounded text-lg leading-none text-ink-400 hover:bg-ink-100 hover:text-ink-700"
                      aria-label={`Remove ${name}`}
                      disabled={loading}
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div>
            <label htmlFor="plant_capacity_ac" className="block text-sm font-medium text-ink-700 mb-1">
              Plant Capacity (AC) <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              id="plant_capacity_ac"
              name="plant_capacity_ac"
              value={formData.plant_capacity_ac}
              onChange={handleChange}
              className={fieldClassName}
              required
              disabled={loading}
            />
          </div>

          <div>
            <label htmlFor="plant_capacity_dc" className="block text-sm font-medium text-ink-700 mb-1">
              Plant Capacity (DC) <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              id="plant_capacity_dc"
              name="plant_capacity_dc"
              value={formData.plant_capacity_dc}
              onChange={handleChange}
              className={fieldClassName}
              required
              disabled={loading}
            />
          </div>

          <div>
            <label htmlFor="tilt_angle" className="block text-sm font-medium text-ink-700 mb-1">
              Tilt Angle <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              id="tilt_angle"
              name="tilt_angle"
              value={formData.tilt_angle}
              onChange={handleChange}
              className={fieldClassName}
              required
              disabled={loading}
            />
          </div>

          <div>
            <label htmlFor="module_in_plant" className="block text-sm font-medium text-ink-700 mb-1">
              Modules in Plant <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              id="module_in_plant"
              name="module_in_plant"
              value={formData.module_in_plant}
              onChange={handleChange}
              className={fieldClassName}
              required
              disabled={loading}
            />
          </div>

          <div>
            <label htmlFor="weight_per_mw_peak" className="block text-sm font-medium text-ink-700 mb-1">
              Weight per MWp <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              id="weight_per_mw_peak"
              name="weight_per_mw_peak"
              value={formData.weight_per_mw_peak}
              onChange={handleChange}
              className={fieldClassName}
              required
              disabled={loading}
            />
          </div>

          <div>
            <label htmlFor="weight_for_complete_plant" className="block text-sm font-medium text-ink-700 mb-1">
              Weight for Complete Plant <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              id="weight_for_complete_plant"
              name="weight_for_complete_plant"
              value={formData.weight_for_complete_plant}
              onChange={handleChange}
              className={fieldClassName}
              required
              disabled={loading}
            />
          </div>

          <div>
            <label htmlFor="pv_module_datasheet" className="block text-sm font-medium text-ink-700 mb-1">
              PV Module Datasheet <span className="text-red-600">*</span>
            </label>
            <select
              id="pv_module_datasheet"
              name="pv_module_datasheet"
              value={formData.pv_module_datasheet}
              onChange={handleChange}
              className={`${fieldClassName} bg-white text-sm`}
              required
              disabled={loading || loadingPvModules}
            >
              <option value="">
                {loadingPvModules
                  ? 'Loading PV modules...'
                  : pvModules.length
                    ? 'Select PV module'
                    : 'No PV modules available'}
              </option>
              {pvModules.map((pvModule) => (
                <option key={pvModule.id} value={pvModule.label}>
                  {pvModule.label}
                </option>
              ))}
            </select>
            {pvModuleError && (
              <p role="alert" className="mt-1 text-sm text-red-600">
                {pvModuleError}
              </p>
            )}
          </div>
          <div>
            <label htmlFor="total_modules" className="block text-sm font-medium text-ink-700 mb-1">
              Total Number of Modules in Plant <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              id="total_modules"
              name="total_modules"
              value={formData.total_modules}
              onChange={handleChange}
              className={fieldClassName}
              required
              disabled={loading}
            />
          </div>

          <div>
            <label htmlFor="mms_weight_per_mwp" className="block text-sm font-medium text-ink-700 mb-1">
              Total MMS Weight per MW Peak <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              id="mms_weight_per_mwp"
              name="mms_weight_per_mwp"
              value={formData.mms_weight_per_mwp}
              onChange={handleChange}
              className={fieldClassName}
              required
              disabled={loading}
            />
          </div>

          <div>
            <label htmlFor="total_mms_weight" className="block text-sm font-medium text-ink-700 mb-1">
              Total MMS Weight for Complete Plant <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              id="total_mms_weight"
              name="total_mms_weight"
              value={formData.total_mms_weight}
              onChange={handleChange}
              className={fieldClassName}
              required
              disabled={loading}
            />
          </div>

          <div>
            <label htmlFor="site_location" className="block text-sm font-medium text-ink-700 mb-1">
              Site Location <span className="text-red-600">*</span>
            </label>
            <textarea
              id="site_location"
              name="site_location"
              value={formData.site_location}
              onChange={handleChange}
              className={`${fieldClassName} min-h-32 resize-y`}
              placeholder="Enter complete site address, district, state, pincode, and other details"
              required
              disabled={loading}
            />
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <button
              type="submit"
              disabled={loading}
              className={`py-2 px-6 rounded-lg font-medium ${
                loading
                  ? 'bg-ink-400 cursor-not-allowed'
                  : 'bg-brand-400 hover:bg-brand-500 text-dark'
              }`}
            >
              {loading ? 'Creating...' : 'Create Mega Project'}
            </button>
          </div>
        </div>

        {error && (
          <div role="alert" className="p-3 bg-red-50 text-red-700 rounded-lg">
            {error}
          </div>
        )}

        {message && (
          <div role="status" className="p-3 bg-green-50 text-green-700 rounded-lg">
            {message}
          </div>
        )}

      </form>
    </div>
  )
}

export default MegaProjectCreate