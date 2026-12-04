import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { MdAdd, MdClose, MdDelete, MdEdit, MdSearch, MdConstruction } from "react-icons/md";
import { useUser } from "../../Context/UserContext";
import { useDebounce } from "../../hooks/UseDebounce";
import {
  createContractor,
  deleteContractor,
  getContractor,
  listContractors,
  updateContractor,
} from "./contractorApi";

import {
  CONTACT_RE,
  DELETE_ROLES,
  MANAGE_ROLES,
  PAGE_SIZES,
  formatDateTime,
  isTokenExpired,
} from "./helpers";
import { DeleteConfirmModal, PaginationFooter } from "./shared";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const EMPTY_FORM = { name: "", contact: "", email: "" };

const validate = (form) => {
  const errors = {};
  if (!form.name.trim()) errors.name = "Contractor name is required.";
  const contact = form.contact.replace(/\D/g, "");
  if (!contact) errors.contact = "Contact number is required.";
  else if (!CONTACT_RE.test(contact))
    errors.contact = "Contact number must be 10 digits without spaces.";
  if (form.email.trim() && !EMAIL_RE.test(form.email.trim()))
    errors.email = "Invalid email format.";
  return errors;
};

// 409 messages name the duplicated field ("contact number" / "email")
const fieldFromConflict = (message = "") =>
  message.toLowerCase().includes("email") ? "email" : "contact";

const ContractorFormModal = ({ mode, contractorId, onClose, onSaved, onAuthExpired }) => {
  const isEdit = mode === "edit";
  const [form, setForm] = useState(EMPTY_FORM);
  const [original, setOriginal] = useState(null);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isEdit) return;
    let cancelled = false;
    (async () => {
      try {
        const { data } = await getContractor(contractorId);
        if (cancelled) return;
        setOriginal(data);
        setForm({ name: data.name ?? "", contact: data.contact ?? "", email: data.email ?? "" });
      } catch (err) {
        if (cancelled) return;
        if (isTokenExpired(err)) return onAuthExpired();
        alert(err.message);
        setFormError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isEdit, contractorId, onAuthExpired]);

  const setField = (key) => (e) => {
    setForm((f) => ({ ...f, [key]: e.target.value }));
    setErrors((er) => ({ ...er, [key]: undefined }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError("");
    const v = validate(form);
    setErrors(v);
    if (Object.keys(v).length) {
      alert(Object.values(v).find(Boolean));
      return;
    }

    setSaving(true);
    try {
      let saved;
      if (isEdit) {
        // Send only changed fields; "" clears the email
        const changes = {};
        const name = form.name.trim();
        const contact = form.contact.replace(/\D/g, "");
        const email = form.email.trim();
        if (name !== (original?.name ?? "")) changes.name = name;
        if (contact !== (original?.contact ?? "")) changes.contact = contact;
        if (email.toLowerCase() !== (original?.email ?? "").toLowerCase()) changes.email = email;
        if (!Object.keys(changes).length) {
          onClose();
          return;
        }
        ({ data: saved } = await updateContractor(contractorId, changes));
      } else {
        ({ data: saved } = await createContractor(form));
      }
      onSaved(saved, isEdit ? "Contractor updated successfully" : "Contractor created successfully");
    } catch (err) {
      if (isTokenExpired(err)) return onAuthExpired();
      if (err.status === 409) {
        alert(err.message);
        setErrors({ [fieldFromConflict(err.message)]: err.message });
      } else {
        alert(err.message);
        setFormError(err.message);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="card w-full max-w-md">
        <div className="card-header">
          <h2 className="card-title">{isEdit ? "Edit Contractor" : "Add Contractor"}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <MdClose size={20} />
          </button>
        </div>

        {loading ? (
          <div className="card-body flex justify-center py-10">
            <div className="h-8 w-8 rounded-full border-4 border-ink-200 border-t-brand-400 animate-spin" />
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate>
            <div className="card-body space-y-4">
              <div>
                <label htmlFor="c-name" className="label label-required">Name</label>
                <input
                  id="c-name"
                  className={`input ${errors.name ? "input-error" : ""}`}
                  value={form.name}
                  onChange={setField("name")}
                  placeholder="e.g. Ravi Builders"
                  disabled={saving}
                  autoFocus
                />
                {errors.name && <p className="error-text">{errors.name}</p>}
              </div>

              <div>
                <label htmlFor="c-contact" className="label label-required">Contact Number</label>
                <input
                  id="c-contact"
                  className={`input ${errors.contact ? "input-error" : ""}`}
                  value={form.contact}
                  onChange={setField("contact")}
                  placeholder="10-digit mobile number"
                  inputMode="numeric"
                  maxLength={14}
                  disabled={saving}
                />
                {errors.contact ? (
                  <p className="error-text">{errors.contact}</p>
                ) : (
                  <p className="help-text">10 digits, no +91 prefix.</p>
                )}
              </div>

              <div>
                <label htmlFor="c-email" className="label">Email</label>
                <input
                  id="c-email"
                  type="email"
                  className={`input ${errors.email ? "input-error" : ""}`}
                  value={form.email}
                  onChange={setField("email")}
                  placeholder="Optional"
                  disabled={saving}
                />
                {errors.email && <p className="error-text">{errors.email}</p>}
                {isEdit && original?.email && !form.email.trim() && !errors.email && (
                  <p className="help-text">Saving will remove the stored email.</p>
                )}
              </div>

              {formError && (
                <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{formError}</div>
              )}
            </div>

            <div className="card-footer sm:justify-end">
              <button type="button" className="btn-outline" onClick={onClose} disabled={saving}>
                Cancel
              </button>
              <button type="submit" className="btn-primary" disabled={saving}>
                {saving ? "Saving..." : isEdit ? "Save Changes" : "Add Contractor"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

const Contractors = () => {
  const { user, logout } = useUser();
  const canManage = MANAGE_ROLES.includes(user?.role);
  const canDelete = DELETE_ROLES.includes(user?.role);

  const [rows, setRows] = useState([]);
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 20, totalPages: 0 });
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 400);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  const [formState, setFormState] = useState(null); // { mode: "create" | "edit", id? }
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  const handleAuthExpired = useCallback(() => logout(), [logout]);

  // Reset to page 1 whenever the search term changes
  useEffect(() => {
    setPage(1);
  }, [debouncedSearch]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    listContractors({ page, limit, search: debouncedSearch })
      .then((body) => {
        if (cancelled) return;
        setRows(body.data || []);
        setPagination(body.pagination || { total: 0, page, limit, totalPages: 0 });
      })
      .catch((err) => {
        if (cancelled) return;
        if (isTokenExpired(err)) return handleAuthExpired();
        alert(err.message);
        setError(err.message);
        setRows([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [page, limit, debouncedSearch, reloadKey, handleAuthExpired]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 3000);
    return () => clearTimeout(t);
  }, [notice]);

  const handleSaved = (saved, message) => {
    const isEdit = formState?.mode === "edit";
    setFormState(null);
    setNotice(message);
    if (isEdit) {
      // Patch in place from the response instead of refetching
      setRows((rs) => rs.map((r) => (r.id === saved.id ? saved : r)));
    } else if (page === 1 && !debouncedSearch) {
      // Newest first: prepend on the first unfiltered page
      setRows((rs) => [saved, ...rs].slice(0, limit));
      setPagination((p) => {
        const total = p.total + 1;
        return { ...p, total, totalPages: Math.ceil(total / p.limit) };
      });
    } else {
      setReloadKey((k) => k + 1);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    setDeleteError("");
    try {
      const body = await deleteContractor(toDelete.id);
      setNotice(body.message || "Contractor deleted successfully");
      setToDelete(null);
      // Step back a page if this was the last row on it
      if (rows.length === 1 && page > 1) setPage((p) => p - 1);
      else setReloadKey((k) => k + 1);
    } catch (err) {
      if (isTokenExpired(err)) return handleAuthExpired();
      alert(err.message);
      setDeleteError(err.message);
    } finally {
      setDeleting(false);
    }
  };

  const { total, totalPages } = pagination;
  const from = total === 0 ? 0 : (page - 1) * limit + 1;

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Contractors</h1>
          <p className="page-subtitle">{total} contractor{total === 1 ? "" : "s"}</p>
        </div>
        {canManage && (
          <button type="button" className="btn-primary" onClick={() => setFormState({ mode: "create" })}>
            <MdAdd size={18} /> Add Contractor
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
              placeholder="Search name, contact or email"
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
            <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>
          </div>
        ) : (
          <div className="overflow-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Name</th>
                  <th>Contact</th>
                  <th>Email</th>
                  <th>Created By</th>
                  <th>Last Updated</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center">
                      <div className="mx-auto h-8 w-8 rounded-full border-4 border-ink-200 border-t-brand-400 animate-spin" />
                    </td>
                  </tr>
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-ink-500">
                      {debouncedSearch ? `No contractors match "${debouncedSearch}".` : "No contractors yet."}
                    </td>
                  </tr>
                ) : (
                  rows.map((c, i) => (
                    <tr key={c.id}>
                      <td className="text-ink-500 tabular-nums">{from + i}</td>
                      <td className="font-semibold">{c.name}</td>
                      <td className="tabular-nums">{c.contact}</td>
                      <td>{c.email || <span className="text-ink-400">—</span>}</td>
                      <td>
                        <div>{c.createdByName || "—"}</div>
                        <div className="text-xs text-ink-500">{formatDateTime(c.created_at)}</div>
                      </td>
                      <td>
                        {c.updated_by ? (
                          <>
                            <div>{c.updatedByName || "—"}</div>
                            <div className="text-xs text-ink-500">{formatDateTime(c.updated_at)}</div>
                          </>
                        ) : (
                          <span className="text-ink-400">—</span>
                        )}
                      </td>
                      <td className="text-right whitespace-nowrap">
                          <Link
                            to={`/equipment?contractor_id=${c.id}`}
                            className="icon-btn"
                            title="View equipment"
                          >
                            <MdConstruction size={18} />
                          </Link>
                          {canManage && (
                            <button
                              type="button"
                              className="icon-btn !text-red-600 hover:!bg-red-50 hover:!text-red-700"
                              title="Edit"
                              onClick={() => setFormState({ mode: "edit", id: c.id })}
                            >
                              <MdEdit size={18} />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              className="icon-btn hover:!text-red-600"
                              title="Delete"
                              onClick={() => {
                                setDeleteError("");
                                setToDelete(c);
                              }}
                            >
                              <MdDelete size={18} />
                            </button>
                          )}
                        </td>
                    </tr>
                  ))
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
        <ContractorFormModal
          mode={formState.mode}
          contractorId={formState.id}
          onClose={() => setFormState(null)}
          onSaved={handleSaved}
          onAuthExpired={handleAuthExpired}
        />
      )}

      {toDelete && (
        <DeleteConfirmModal
          title="Delete contractor?"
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

export default Contractors;
