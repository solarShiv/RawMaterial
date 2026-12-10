import React, { useCallback, useEffect, useState } from "react";
import { MdAdd, MdArrowDownward, MdArrowUpward, MdClose, MdDelete, MdEdit, MdSearch } from "react-icons/md";
import { useUser } from "../../Context/UserContext";
import { useDebounce } from "../../hooks/UseDebounce";
import {
  createDepartment,
  deleteDepartment,
  listDepartments,
  renameDepartment,
} from "./departmentApi";
import { PAGE_SIZES, formatDateTime, isTokenExpired } from "../Contractor/helpers";
import { DeleteConfirmModal, ErrorBox, PaginationFooter, Spinner } from "../Contractor/shared";

// Read: Admin, Purchase, Store, Production (enforced by the route). Create / rename / delete: Admin only.

const DEPARTMENT_MANAGE_ROLES = ["Admin"];

const DepartmentFormModal = ({ department, onClose, onSaved, onAuthExpired }) => {
  const isEdit = Boolean(department);
  const [name, setName] = useState(department?.name ?? "");
  const [nameError, setNameError] = useState("");
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError("");
    const trimmed = name.trim();
    if (!trimmed) {
      setNameError("Department name is required.");
      return;
    }
    // Show the user exactly what will be stored
    if (trimmed !== name) setName(trimmed);
    if (isEdit && trimmed === department.name) {
      onClose();
      return;
    }

    setSaving(true);
    try {
      const { data } = isEdit
        ? await renameDepartment(department.id, trimmed)
        : await createDepartment(trimmed);
      onSaved(data, isEdit ? "Department renamed successfully" : "Department created successfully");
    } catch (err) {
      if (isTokenExpired(err)) return onAuthExpired();
      // 400 (blank name) and 409 (duplicate) belong on the name field
      if (err.status === 409 || err.status === 400) setNameError(err.message);
      else setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="card w-full max-w-md">
        <div className="card-header">
          <h2 className="card-title">{isEdit ? "Rename Department" : "Add Department"}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <MdClose size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate>
          <div className="card-body space-y-4">
            <div>
              <label htmlFor="d-name" className="label label-required">Department Name</label>
              <input
                id="d-name"
                className={`input ${nameError ? "input-error" : ""}`}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setNameError("");
                }}
                onBlur={() => setName((n) => n.trim())}
                placeholder="e.g. Accounts"
                disabled={saving}
                autoFocus
              />
              {nameError ? (
                <p className="error-text">{nameError}</p>
              ) : (
                <p className="help-text">Must be unique (case-insensitive).</p>
              )}
            </div>
            {formError && <ErrorBox>{formError}</ErrorBox>}
          </div>

          <div className="card-footer sm:justify-end">
            <button type="button" className="btn-outline" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving ? "Saving..." : isEdit ? "Save" : "Add Department"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

const Departments = () => {
  const { user, logout } = useUser();
  const canManage = DEPARTMENT_MANAGE_ROLES.includes(user?.role);

  const [rows, setRows] = useState([]);
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 20, totalPages: 0 });
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [sortOrder, setSortOrder] = useState("asc");
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 400);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  const [formState, setFormState] = useState(null); // { department?: row }
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  const handleAuthExpired = useCallback(() => logout(), [logout]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, sortOrder]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    listDepartments({ page, limit, search: debouncedSearch, sortOrder })
      .then((body) => {
        if (cancelled) return;
        setRows(body.data || []);
        setPagination(body.pagination || { total: 0, page, limit, totalPages: 0 });
      })
      .catch((err) => {
        if (cancelled) return;
        if (isTokenExpired(err)) return handleAuthExpired();
        setError(err.message);
        setRows([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [page, limit, debouncedSearch, sortOrder, reloadKey, handleAuthExpired]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 3000);
    return () => clearTimeout(t);
  }, [notice]);

  const handleSaved = (saved, message) => {
    const isEdit = Boolean(formState?.department);
    setFormState(null);
    setNotice(message);
    if (isEdit && saved) {
      // Patch in place; a rename may move the row, but keep it visible until the next load
      setRows((rs) => rs.map((r) => (r.id === saved.id ? saved : r)));
    } else {
      // List is sorted by name, so the new row's position is server-decided
      setReloadKey((k) => k + 1);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    setDeleteError("");
    try {
      const body = await deleteDepartment(toDelete.id);
      setNotice(body.message || "Department deleted successfully");
      setToDelete(null);
      if (rows.length === 1 && page > 1) setPage((p) => p - 1);
      else setReloadKey((k) => k + 1);
    } catch (err) {
      if (isTokenExpired(err)) return handleAuthExpired();
      // 409: users were attached between page load and click — refresh counts too
      setDeleteError(err.message);
      if (err.status === 409) setReloadKey((k) => k + 1);
    } finally {
      setDeleting(false);
    }
  };

  const { total, totalPages } = pagination;
  const from = total === 0 ? 0 : (page - 1) * limit + 1;
  const colSpan = canManage ? 5 : 4;

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Departments</h1>
          <p className="page-subtitle">{total} department{total === 1 ? "" : "s"}</p>
        </div>
        {canManage && (
          <button type="button" className="btn-primary" onClick={() => setFormState({})}>
            <MdAdd size={18} /> Add Department
          </button>
        )}
      </div>

      {notice && (
        <div className="rounded-lg bg-green-50 p-3 text-sm text-green-700">{notice}</div>
      )}

      <div className="card">
        <div className="card-header">
          <div className="relative w-full sm:max-w-sm">
            <MdSearch className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" size={18} />
            <input
              className="input pl-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search department name"
            />
          </div>
          <div className="flex items-center gap-2 text-sm text-ink-600">
            <span>Rows</span>
            <select
              className="input w-20 py-1.5"
              value={limit}
              onChange={(e) => {
                setLimit(Number(e.target.value));
                setPage(1);
              }}
            >
              {PAGE_SIZES.map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </div>
        </div>

        {error ? (
          <div className="card-body">
            <ErrorBox>{error}</ErrorBox>
          </div>
        ) : (
          <div className="overflow-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 font-semibold"
                      onClick={() => setSortOrder((s) => (s === "asc" ? "desc" : "asc"))}
                      title="Sort by name"
                    >
                      Name
                      {sortOrder === "asc" ? <MdArrowUpward size={14} /> : <MdArrowDownward size={14} />}
                    </button>
                  </th>
                  <th className="text-right">Users</th>
                  <th>Created</th>
                  {canManage && <th className="text-right">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={colSpan} className="py-10 text-center">
                      <Spinner />
                    </td>
                  </tr>
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={colSpan} className="py-10 text-center text-ink-500">
                      {debouncedSearch ? `No departments match "${debouncedSearch}".` : "No departments yet."}
                    </td>
                  </tr>
                ) : (
                  rows.map((d, i) => {
                    const hasUsers = d.usersCount > 0;
                    return (
                      <tr key={d.id}>
                        <td className="text-ink-500 tabular-nums">{from + i}</td>
                        <td className="font-semibold">{d.name}</td>
                        <td className="text-right tabular-nums">{d.usersCount ?? 0}</td>
                        <td>{formatDateTime(d.createdAt)}</td>
                        {canManage && (
                          <td className="text-right whitespace-nowrap">
                            <button
                              type="button"
                              className="icon-btn"
                              title="Rename"
                              onClick={() => setFormState({ department: d })}
                            >
                              <MdEdit size={18} />
                            </button>
                            {/* span carries the tooltip, since disabled buttons don't fire hover */}
                            <span
                              title={
                                hasUsers
                                  ? `Cannot delete: ${d.usersCount} user(s) are still assigned`
                                  : "Delete"
                              }
                            >
                              <button
                                type="button"
                                className="icon-btn hover:!text-red-600 disabled:cursor-not-allowed disabled:opacity-40"
                                disabled={hasUsers}
                                onClick={() => {
                                  setDeleteError("");
                                  setToDelete(d);
                                }}
                              >
                                <MdDelete size={18} />
                              </button>
                            </span>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        <PaginationFooter
          page={page}
          limit={limit}
          total={total}
          totalPages={totalPages}
          loading={loading}
          onPageChange={setPage}
        />
      </div>

      {formState && (
        <DepartmentFormModal
          department={formState.department}
          onClose={() => setFormState(null)}
          onSaved={handleSaved}
          onAuthExpired={handleAuthExpired}
        />
      )}

      {toDelete && (
        <DeleteConfirmModal
          title="Delete department?"
          name={toDelete.name}
          deleting={deleting}
          error={deleteError}
          onCancel={() => setToDelete(null)}
          onConfirm={handleDelete}
        />
      )}
    </div>
  );
};

export default Departments;
