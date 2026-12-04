import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import Api from "../../../../auth/Api";
import { ArrowLeft, Box, AlertCircle, Plus, RefreshCw, Warehouse } from "lucide-react";
import { getUserWarehouseId, containerListUrl, apiErrorText } from "../../../../utils/warehouse";

const NO_WAREHOUSE_MSG = "No warehouse is assigned to your login. Please contact the admin.";
const BACK_PATH = "/item-wise-container";

// Accepts { data: [...] } or a bare array; containers may use id or _id
const normalizeContainers = (payload) => {
  const list = Array.isArray(payload) ? payload : payload?.data;
  return (Array.isArray(list) ? list : [])
    .map((c) => ({ id: c.id ?? c._id, name: c.name }))
    .filter((c) => c.id != null && c.name);
};

const AddContainer = () => {
  const navigate = useNavigate();
  const [warehouseId] = useState(getUserWarehouseId);
  const [warehouseName, setWarehouseName] = useState("");
  const [warehouseLoading, setWarehouseLoading] = useState(!!warehouseId);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const [containers, setContainers] = useState([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState("");

  const fetchContainers = async () => {
    if (!warehouseId) {
      setListError(NO_WAREHOUSE_MSG);
      setContainers([]);
      setListLoading(false);
      return;
    }
    try {
      setListLoading(true);
      setListError("");
      const response = await Api.get(containerListUrl(warehouseId));
      if (response.data?.success === false) {
        setListError(response.data?.message || "Failed to fetch containers");
        setContainers([]);
      } else {
        setContainers(normalizeContainers(response.data));
      }
    } catch (err) {
      console.error("Error fetching containers:", err);
      setListError(apiErrorText(err, "Failed to fetch containers"));
      setContainers([]);
    } finally {
      setListLoading(false);
    }
  };

  useEffect(() => {
    fetchContainers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Login saves only the warehouse ID; look up its name to show on screen
  useEffect(() => {
    if (!warehouseId) return;
    const fetchWarehouseName = async () => {
      try {
        const res = await Api.get("/purchase/warehouses");
        const match = (res?.data?.data || []).find(
          (w) => String(w._id ?? w.id) === String(warehouseId)
        );
        setWarehouseName(match?.warehouseName || "");
      } catch (err) {
        console.error("Error fetching warehouses:", err);
      } finally {
        setWarehouseLoading(false);
      }
    };
    fetchWarehouseName();
  }, [warehouseId]);

  const warehouseLabel = !warehouseId
    ? "Not assigned"
    : warehouseLoading
    ? "Loading…"
    : warehouseName || "Assigned warehouse";

  const trimmed = name.trim();
  const term = trimmed.toLowerCase();
  const duplicate = !!term && containers.some((c) => c.name.trim().toLowerCase() === term);
  // While typing, the list narrows to similar names so duplicates are easy to spot
  const visibleContainers = term
    ? containers.filter((c) => c.name.toLowerCase().includes(term))
    : containers;

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!trimmed) {
      setError("Container name is required");
      return;
    }
    if (!warehouseId) {
      setError(NO_WAREHOUSE_MSG);
      return;
    }
    if (duplicate) {
      setError(`A container named "${trimmed}" already exists in this warehouse`);
      return;
    }

    setSaving(true);
    setError("");

    try {
      const response = await Api.post("/common/container", { name: trimmed, warehouseId });
      if (response.data?.success === false) {
        setError(response.data?.message || "Failed to add container");
        return;
      }
      const created = response.data?.data;
      // Go to Item Wise Container with the new container pre-selected
      navigate(BACK_PATH, {
        state: {
          message: `Container "${trimmed}" added to ${warehouseName || "your warehouse"}`,
          newContainerId: created?.id ?? created?._id ?? null,
          newContainerName: trimmed,
        },
      });
    } catch (err) {
      setError(apiErrorText(err, "Failed to add container. Please try again."));
      console.error("Error adding container:", err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-4 sm:p-6">
      <div className="mx-auto max-w-2xl space-y-4">
        <Link
          to={BACK_PATH}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-600 hover:text-ink-950"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Item Wise Container
        </Link>

        <form onSubmit={handleSubmit} className="card overflow-hidden">
          <div className="card-header">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-ink-950 text-brand-400">
                <Box className="h-5 w-5" />
              </span>
              <div>
                <h2 className="card-title">Add Container</h2>
                <p className="card-subtitle">Create a storage container in your warehouse</p>
              </div>
            </div>
            <span
              title="Containers are created in your assigned warehouse"
              className={`inline-flex items-center gap-1.5 self-start rounded-lg border px-3 py-1.5 text-xs font-semibold sm:self-auto ${
                warehouseId
                  ? "border-ink-300 bg-ink-50 text-ink-800"
                  : "border-red-200 bg-red-50 text-red-700"
              }`}
            >
              <Warehouse className="h-3.5 w-3.5" />
              {warehouseLabel}
            </span>
          </div>

          <div className="card-body space-y-4">
            <div>
              <label htmlFor="container-name" className="label label-required">
                Container name
              </label>
              <input
                type="text"
                id="container-name"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (error) setError("");
                }}
                className={`input h-11 text-base ${duplicate || error ? "input-error" : ""}`}
                placeholder="e.g. Rack A-01"
                disabled={saving || !warehouseId}
                autoFocus
              />
              {duplicate ? (
                <p className="error-text">This name is already used in this warehouse.</p>
              ) : (
                <p className="help-text">Use a short, unique name your team will recognise on the shelf.</p>
              )}
            </div>

            {error && !duplicate && (
              <div className="flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
              </div>
            )}
          </div>

          <div className="card-footer sm:justify-end">
            <Link to={BACK_PATH} className="btn-outline">
              Cancel
            </Link>
            <button
              type="submit"
              disabled={saving || !warehouseId || !trimmed || duplicate}
              className="btn-primary"
            >
              {saving ? (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-ink-950/30 border-t-ink-950" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              {saving ? "Adding…" : "Add Container"}
            </button>
          </div>
        </form>

        {/* Existing containers in this warehouse */}
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">
                {term ? "Similar containers" : "Existing containers"}
              </h3>
              <p className="card-subtitle">
                {term
                  ? `${visibleContainers.length} of ${containers.length} match "${trimmed}"`
                  : `${containers.length} in ${warehouseLabel}`}
              </p>
            </div>
            <button
              type="button"
              onClick={fetchContainers}
              disabled={listLoading}
              aria-label="Refresh"
              title="Refresh"
              className="icon-btn self-start border border-ink-300 sm:self-auto"
            >
              <RefreshCw className={`h-4 w-4 ${listLoading ? "animate-spin" : ""}`} />
            </button>
          </div>

          <div className="card-body">
            {listLoading && containers.length === 0 ? (
              <div className="flex flex-wrap gap-2">
                {Array.from({ length: 6 }).map((_, i) => (
                  <span key={i} className="h-8 w-24 animate-pulse rounded-lg bg-ink-100" />
                ))}
              </div>
            ) : listError ? (
              <p className="py-6 text-center text-sm font-medium text-red-600">{listError}</p>
            ) : visibleContainers.length === 0 ? (
              <p className="py-6 text-center text-sm text-ink-500">
                {containers.length === 0
                  ? "No containers yet — this will be the first one."
                  : "No similar names. Good to go."}
              </p>
            ) : (
              <div className="flex max-h-72 flex-wrap gap-2 overflow-y-auto">
                {visibleContainers.map((c) => {
                  const exact = c.name.trim().toLowerCase() === term;
                  return (
                    <span
                      key={c.id}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium ${
                        exact
                          ? "border-red-300 bg-red-50 text-red-800"
                          : "border-ink-200 bg-ink-50 text-ink-900"
                      }`}
                    >
                      <Box className="h-3.5 w-3.5 text-ink-400" />
                      {c.name}
                    </span>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default AddContainer;
