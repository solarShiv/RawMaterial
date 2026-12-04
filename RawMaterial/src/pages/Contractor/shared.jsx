import React from "react";

export const Spinner = ({ className = "h-8 w-8" }) => (
  <div className={`mx-auto rounded-full border-4 border-ink-200 border-t-brand-400 animate-spin ${className}`} />
);

export const ErrorBox = ({ children }) => (
  <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{children}</div>
);

export const DeleteConfirmModal = ({ title, name, deleting, error, onCancel, onConfirm }) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
    <div className="card w-full max-w-sm">
      <div className="card-body space-y-3">
        <h2 className="card-title">{title}</h2>
        <p className="text-sm text-ink-600">
          <span className="font-semibold text-ink-950">{name}</span> will be permanently deleted.
          This cannot be undone.
        </p>
        {error && <ErrorBox>{error}</ErrorBox>}
      </div>
      <div className="card-footer sm:justify-end">
        <button type="button" className="btn-outline" onClick={onCancel} disabled={deleting}>
          Cancel
        </button>
        <button type="button" className="btn-danger" onClick={onConfirm} disabled={deleting}>
          {deleting ? "Deleting..." : "Delete"}
        </button>
      </div>
    </div>
  </div>
);

export const PaginationFooter = ({ page, limit, total, totalPages, loading, onPageChange }) => {
  const from = total === 0 ? 0 : (page - 1) * limit + 1;
  const to = Math.min(page * limit, total);
  return (
    <div className="card-footer">
      <span className="text-sm text-ink-600">
        {total === 0 ? "No results" : `Showing ${from}–${to} of ${total}`}
      </span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="btn-outline btn-sm"
          disabled={loading || page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          Previous
        </button>
        <span className="text-sm text-ink-600 tabular-nums">
          Page {totalPages === 0 ? 0 : page} of {totalPages}
        </span>
        <button
          type="button"
          className="btn-outline btn-sm"
          disabled={loading || page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          Next
        </button>
      </div>
    </div>
  );
};
