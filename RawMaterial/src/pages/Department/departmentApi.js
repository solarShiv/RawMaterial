import Api from "../../auth/Api";

// Department API — see "Department CRUD API — Frontend Integration Guide".
// Success: { success, message, data?, pagination? }. Create returns 201, the rest 200.
// Failures are re-thrown as an Error carrying `status` and the server's
// user-facing `message`, which is safe to show verbatim.

const BASE = "/v2/common/department";

const request = async (config) => {
  try {
    const res = await Api(config);
    const body = res?.data;
    if (!body?.success) {
      const err = new Error(body?.message || "Something went wrong");
      err.status = res?.status;
      throw err;
    }
    return body;
  } catch (error) {
    if (error.status !== undefined && !error.response) throw error;
    const err = new Error(
      error?.response?.data?.message || error?.message || "Something went wrong"
    );
    err.status = error?.response?.status;
    throw err;
  }
};

// limit is capped at 100 server-side; sortOrder is "asc" | "desc" (by name)
export const listDepartments = ({ page = 1, limit = 20, search = "", sortOrder = "asc" } = {}) => {
  const params = { page, limit: Math.min(limit, 100), sortOrder };
  if (search.trim()) params.search = search.trim();
  return request({ method: "get", url: `${BASE}/show`, params });
};

export const getDepartment = (id) =>
  request({ method: "get", url: `${BASE}/${id}` });

export const createDepartment = (name) =>
  request({ method: "post", url: `${BASE}/create`, data: { name: name.trim() } });

// Rename is the only update — name is the only editable field
export const renameDepartment = (id, name) =>
  request({ method: "put", url: `${BASE}/${id}`, data: { name: name.trim() } });

// 409 if users are still attached; no `data` on success
export const deleteDepartment = (id) =>
  request({ method: "delete", url: `${BASE}/${id}` });
