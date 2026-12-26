import React, { useEffect, useState } from 'react'
import {
  HiSearch,
  HiX,
  HiChevronLeft,
  HiChevronRight,
  HiSortDescending,
  HiSortAscending,
  HiLocationMarker,
  HiOfficeBuilding,
  HiLightningBolt,
  HiUserCircle,
  HiViewGrid,
  HiEye,
  HiArrowLeft,
} from 'react-icons/hi'
import { fetchMegaProjectsPage, fetchItemNameMap } from './megaProjectApi'
import ProjectItemsPanel from './ProjectItemsPanel'

const PAGE_SIZES = [10, 25, 50]

const show = (value) => (value === null || value === undefined || value === '' ? '—' : value)

const itemCounts = (project) => {
  const c = project.item_counts || {}
  const structure = Number(c.structure_items) || 0
  const mounting = Number(c.mounting_structure_items) || 0
  const common = Number(c.common_items) || 0
  return { structure, mounting, common, total: structure + mounting + common }
}

const configList = (project) =>
  Array.isArray(project.table_configuration) ? project.table_configuration.filter(Boolean) : []


const plateText = ({ table_plate: plate }) => {
  if (plate === null || plate === undefined) return ''
  return typeof plate === 'object' ? JSON.stringify(plate) : String(plate)
}

// ---------- small building blocks ----------

const ConfigChips = ({ configs }) =>
  configs.length ? (
    <div className="flex flex-wrap gap-1">
      {configs.map((config, index) => {
        // Older projects store plain names; newer ones store { name, quantity }.
        const label =
          typeof config === 'string'
            ? config
            : `${config.name ?? ''}${config.quantity != null ? ` × ${config.quantity}` : ''}`
        return (
          <span
            key={`${label}-${index}`}
            className="inline-flex items-center gap-1 rounded-md border border-ink-200 bg-ink-50 px-2 py-0.5 text-xs font-medium text-ink-800"
          >
            <HiViewGrid className="h-3 w-3 text-ink-400" />
            {label}
          </span>
        )
      })}
    </div>
  ) : (
    <span className="text-xs text-ink-400">Not configured</span>
  )

// Three item counts side by side
const CountStrip = ({ counts, compact = false }) => (
  <div className={`grid grid-cols-3 overflow-hidden rounded-lg border border-ink-200 ${compact ? 'text-[11px]' : 'text-xs'}`}>
    {[
      ['Structure', counts.structure],
      ['Mounting', counts.mounting],
      ['Common', counts.common],
    ].map(([label, value], i) => (
      <div key={label} className={`px-2 py-1.5 text-center ${i > 0 ? 'border-l border-ink-200' : ''} ${value > 0 ? 'bg-brand-50' : 'bg-white'}`}>
        <div className={`font-bold tabular-nums ${compact ? 'text-sm' : 'text-base'} ${value > 0 ? 'text-ink-950' : 'text-ink-300'}`}>
          {value}
        </div>
        <div className="text-ink-500">{label}</div>
      </div>
    ))}
  </div>
)

const Field = ({ label, value }) => (
  <div className="min-w-0">
    <dt className="text-[11px] font-medium uppercase tracking-wide text-ink-400">{label}</dt>
    <dd className="truncate text-sm font-medium text-ink-900" title={value !== '—' ? value : undefined}>
      {value}
    </dd>
  </div>
)

// Opens the project's full-screen view; shows the item total
const ViewItemsButton = ({ total, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={total === 0}
    className="btn-outline mt-2 w-full justify-center px-2.5 py-1.5 text-xs disabled:cursor-not-allowed disabled:opacity-50"
  >
    <HiEye /> {total === 0 ? 'No items' : `View ${total} item${total === 1 ? '' : 's'}`}
  </button>
)

const SkeletonRows = () => (
  <div className="space-y-3 p-4">
    {[0, 1, 2].map((i) => (
      <div key={i} className="h-20 animate-pulse rounded-xl bg-ink-100" />
    ))}
  </div>
)

// ---------- page ----------

const MegaProjectHistory = () => {
  const [projects, setProjects] = useState([])
  const [pagination, setPagination] = useState({ total: 0, totalPages: 1 })
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(10)
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [sortOrder, setSortOrder] = useState('desc')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [itemsProject, setItemsProject] = useState(null) // project open in the full-screen view
  const [itemNames, setItemNames] = useState({})

  // Item names for the BOM item ids (loaded once; ids are shown if this fails)
  useEffect(() => {
    fetchItemNameMap().then(setItemNames).catch(() => {})
  }, [])

  // Search 400 ms after the user stops typing
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput)
      setPage(1)
    }, 400)
    return () => clearTimeout(timer)
  }, [searchInput])

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      setLoading(true)
      setError('')
      try {
        const result = await fetchMegaProjectsPage({ page, limit, search, sortOrder })
        if (cancelled) return
        setProjects(result.data)
        setPagination({
          total: Number(result.pagination.total) || 0,
          totalPages: Math.max(1, Number(result.pagination.totalPages) || 1),
        })
      } catch (requestError) {
        if (cancelled) return
        setProjects([])
        setError(
          requestError.response?.data?.message ||
            requestError.message ||
            'Failed to load mega projects'
        )
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [page, limit, search, sortOrder, reloadKey])

  const { total, totalPages } = pagination
  const from = total === 0 ? 0 : (page - 1) * limit + 1
  const to = Math.min(page * limit, total)
  const firstLoad = loading && projects.length === 0

  const openProject = (project) => {
    setItemsProject(project)
    window.scrollTo({ top: 0 })
  }

  // Full-screen view of one project: every field, then its BOM items.
  // The list keeps its page, search and sort for when the user goes back.
  if (itemsProject) {
    const project = itemsProject
    const counts = itemCounts(project)
    return (
      <div className="p-4 sm:p-6">
        <div className="mx-auto max-w-[1600px] space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-3">
              <button
                type="button"
                onClick={() => setItemsProject(null)}
                aria-label="Back to Mega Project History"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-ink-200 bg-white text-ink-600 hover:bg-ink-100"
              >
                <HiArrowLeft className="h-4 w-4" />
              </button>
              <div className="min-w-0">
                <h1 className="break-words text-lg font-bold text-ink-950 sm:text-xl">{show(project.name)}</h1>
                <p className="flex items-center gap-1 text-sm text-ink-600">
                  <HiOfficeBuilding className="h-4 w-4 shrink-0 text-ink-400" />
                  {show(project.client)}
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-brand-100 px-3 py-1 text-sm font-bold text-ink-950">
              <HiLightningBolt className="h-4 w-4" />
              {show(project.capacity)}
            </span>
          </div>

          <div className="card space-y-4 p-4 sm:p-5">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 lg:grid-cols-4">
              <Field label="Consultant" value={show(project.consultant)} />
              <Field label="EPC" value={show(project.epc)} />
              <Field label="Plant AC" value={show(project.plant_capacity_ac)} />
              <Field label="Plant DC" value={show(project.plant_capacity_dc)} />
              <Field label="Tilt Angle" value={show(project.tilt_angle)} />
              <Field label="PV Datasheet" value={show(project.pv_module_datasheet)} />
              <Field label="Modules in Plant" value={show(project.module_in_plant)} />
              <Field label="Weight per MWp" value={show(project.weight_per_mw_peak)} />
              <Field label="Weight for Complete Plant" value={show(project.weight_for_complete_plant)} />
              {plateText(project) && <Field label="Table Plate" value={plateText(project)} />}
            </dl>

            <div>
              <div className="mb-1 text-[11px] font-medium uppercase tracking-wide text-ink-400">Site Location</div>
              <div className="flex gap-1.5 text-sm text-ink-800">
                <HiLocationMarker className="mt-0.5 h-4 w-4 shrink-0 text-ink-400" />
                <span className="break-words">{show(project.site_location)}</span>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <div className="mb-1 text-[11px] font-medium uppercase tracking-wide text-ink-400">Table Config</div>
                <ConfigChips configs={configList(project)} />
              </div>
              <div>
                <div className="mb-1 text-[11px] font-medium uppercase tracking-wide text-ink-400">BOM Items</div>
                <CountStrip counts={counts} />
              </div>
            </div>
          </div>

          <ProjectItemsPanel key={project.id} project={project} itemNames={itemNames} />
        </div>
      </div>
    )
  }

  return (
    <div className="p-4 sm:p-6">
      <div className="mx-auto max-w-[1600px] space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-ink-950 sm:text-xl">Mega Project History</h1>
            <p className="text-sm text-ink-500">All mega projects with their BOM items.</p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-ink-200 bg-white px-3 py-1 text-sm text-ink-600 shadow-sm">
            <b className="tabular-nums text-ink-950">{total}</b> project{total === 1 ? '' : 's'}
          </span>
        </div>

        {/* Filters */}
        <div className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <HiSearch className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
            <input
              type="text"
              aria-label="Search mega projects"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              className="input w-full pl-9 pr-9"
              placeholder="Search by project, client or location..."
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-ink-400 hover:bg-ink-100 hover:text-ink-700"
              >
                <HiX />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              setSortOrder((current) => (current === 'desc' ? 'asc' : 'desc'))
              setPage(1)
            }}
            className="btn-outline w-full justify-center whitespace-nowrap sm:w-auto"
            title="Sort by created date"
          >
            {sortOrder === 'desc' ? <HiSortDescending /> : <HiSortAscending />}
            {sortOrder === 'desc' ? 'Newest first' : 'Oldest first'}
          </button>
        </div>

        {/* Results */}
        <div className="card overflow-hidden">
          {error ? (
            <div className="p-10 text-center">
              <p role="alert" className="font-semibold text-red-600">{error}</p>
              <button type="button" onClick={() => setReloadKey((k) => k + 1)} className="btn-outline mt-3">Retry</button>
            </div>
          ) : firstLoad ? (
            <SkeletonRows />
          ) : projects.length === 0 ? (
            <div className="p-12 text-center">
              <HiOfficeBuilding className="mx-auto h-10 w-10 text-ink-300" />
              <p className="mt-3 font-semibold text-ink-800">No mega projects found</p>
              <p className="mt-1 text-sm text-ink-500">
                {search ? `Nothing matches "${search}". Try a different search.` : 'Created projects will appear here.'}
              </p>
            </div>
          ) : (
            <div className={loading ? 'pointer-events-none opacity-60 transition-opacity' : 'transition-opacity'}>
              {/* Desktop table */}
              <div className="hidden xl:block">
                <table className="table table-compact w-full table-fixed">
                  <colgroup>
                    <col className="w-10" />
                    <col className="w-[26%]" />
                    <col className="w-[17%]" />
                    <col className="w-[24%]" />
                    <col className="w-[13%]" />
                    <col className="w-[18%]" />
                  </colgroup>
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Project</th>
                      <th>Capacity</th>
                      <th>Site Location</th>
                      <th>Table Config</th>
                      <th>BOM Items</th>
                    </tr>
                  </thead>
                  <tbody>
                    {projects.map((project, index) => {
                      const counts = itemCounts(project)
                      return (
                        <tr key={project.id} className="align-top">
                          <td className="text-xs tabular-nums text-ink-400">{from + index}</td>
                          <td>
                            <div className="break-words font-semibold text-ink-950">{show(project.name)}</div>
                            <div className="mt-0.5 flex items-center gap-1 text-xs text-ink-600">
                              <HiOfficeBuilding className="h-3.5 w-3.5 shrink-0 text-ink-400" />
                              <span className="truncate" title={project.client}>{show(project.client)}</span>
                            </div>
                            <div className="mt-0.5 flex items-center gap-1 text-xs text-ink-500">
                              <HiUserCircle className="h-3.5 w-3.5 shrink-0 text-ink-400" />
                              <span className="truncate">Consultant: {show(project.consultant)}</span>
                            </div>
                            <div className="mt-0.5 truncate text-xs text-ink-500" title={project.epc || undefined}>
                              EPC: <span className="text-ink-700">{show(project.epc)}</span>
                            </div>
                          </td>
                          <td className="text-xs text-ink-600">
                            <div className="flex items-center gap-1 text-sm font-semibold text-ink-950">
                              <HiLightningBolt className="h-4 w-4 text-brand-500" />
                              {show(project.capacity)}
                            </div>
                            <div className="mt-1">AC <b className="text-ink-800">{show(project.plant_capacity_ac)}</b></div>
                            <div>DC <b className="text-ink-800">{show(project.plant_capacity_dc)}</b></div>
                            <div>Tilt <b className="text-ink-800">{show(project.tilt_angle)}</b></div>
                            <div>PV Datasheet <b className="text-ink-800">{show(project.pv_module_datasheet)}</b></div>
                          </td>
                          <td>
                            <div className="flex gap-1 text-xs text-ink-700">
                              <HiLocationMarker className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-400" />
                              <span className="line-clamp-3" title={project.site_location}>{show(project.site_location)}</span>
                            </div>
                          </td>
                          <td>
                            <ConfigChips configs={configList(project)} />
                            {plateText(project) && (
                              <div className="mt-1.5 text-xs text-ink-500">
                                Table Plate: <span className="break-words text-ink-800">{plateText(project)}</span>
                              </div>
                            )}
                          </td>
                          <td>
                            <CountStrip counts={counts} compact />
                            <ViewItemsButton total={counts.total} onClick={() => openProject(project)} />
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile / tablet cards */}
              <div className="grid gap-3 p-3 sm:gap-4 sm:p-4 md:grid-cols-2 xl:hidden">
                {projects.map((project) => {
                  const counts = itemCounts(project)
                  return (
                    <article key={project.id} className="flex min-w-0 flex-col rounded-xl border border-ink-200 bg-white p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="break-words font-bold text-ink-950">{show(project.name)}</h3>
                          <div className="mt-0.5 flex items-center gap-1 text-xs text-ink-600">
                            <HiOfficeBuilding className="h-3.5 w-3.5 shrink-0 text-ink-400" />
                            <span className="truncate">{show(project.client)}</span>
                          </div>
                        </div>
                        <span className="inline-flex max-w-[45%] shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-brand-100 px-2.5 py-1 text-xs font-bold text-ink-950">
                          <HiLightningBolt className="h-3.5 w-3.5" />
                          {show(project.capacity)}
                        </span>
                      </div>

                      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5 rounded-lg bg-ink-50 p-3 sm:grid-cols-3 md:grid-cols-2">
                        <Field label="Plant AC" value={show(project.plant_capacity_ac)} />
                        <Field label="Plant DC" value={show(project.plant_capacity_dc)} />
                        <Field label="Tilt Angle" value={show(project.tilt_angle)} />
                        <Field label="Consultant" value={show(project.consultant)} />
                        <Field label="EPC" value={show(project.epc)} />
                        <Field label="PV Datasheet" value={show(project.pv_module_datasheet)} />
                        {plateText(project) && <Field label="Table Plate" value={plateText(project)} />}
                      </dl>

                      <div className="mt-3 flex gap-1.5 text-xs text-ink-700">
                        <HiLocationMarker className="mt-0.5 h-4 w-4 shrink-0 text-ink-400" />
                        <span className="line-clamp-2" title={project.site_location}>{show(project.site_location)}</span>
                      </div>

                      <div className="mt-3">
                        <div className="mb-1 text-[11px] font-medium uppercase tracking-wide text-ink-400">Table Config</div>
                        <ConfigChips configs={configList(project)} />
                      </div>

                      <div className="mt-3">
                        <CountStrip counts={counts} />
                        <ViewItemsButton total={counts.total} onClick={() => openProject(project)} />
                      </div>
                    </article>
                  )
                })}
              </div>
            </div>
          )}

          {/* Pagination */}
          {!error && total > 0 && (
            <div className="flex flex-col gap-3 border-t border-ink-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center justify-between gap-4 text-sm text-ink-600 sm:justify-start">
                <span>
                  Showing <b className="text-ink-900">{from}–{to}</b> of <b className="text-ink-900">{total}</b>
                </span>
                <label className="flex items-center gap-2">
                  <span className="hidden sm:inline">Rows</span>
                  <select
                    value={limit}
                    onChange={(event) => {
                      setLimit(Number(event.target.value))
                      setPage(1)
                    }}
                    className="input w-auto py-1"
                    aria-label="Rows per page"
                  >
                    {PAGE_SIZES.map((size) => (
                      <option key={size} value={size}>{size}</option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="flex items-center justify-between gap-2 sm:justify-end">
                <button
                  type="button"
                  onClick={() => setPage((current) => current - 1)}
                  disabled={page <= 1 || loading}
                  className="btn-outline px-2.5 py-1.5 text-xs"
                >
                  <HiChevronLeft /> Prev
                </button>
                <span className="text-sm text-ink-600">
                  Page <b className="text-ink-900">{page}</b> of <b className="text-ink-900">{totalPages}</b>
                </span>
                <button
                  type="button"
                  onClick={() => setPage((current) => current + 1)}
                  disabled={page >= totalPages || loading}
                  className="btn-outline px-2.5 py-1.5 text-xs"
                >
                  Next <HiChevronRight />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

    </div>
  )
}

export default MegaProjectHistory
