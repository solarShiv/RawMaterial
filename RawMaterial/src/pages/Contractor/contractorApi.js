import Api from "../../auth/Api";

// Contractor API — see "Contractor API — Frontend Integration Guide".
// Every response shares { success, message, data, pagination? }.
// Failures are re-thrown as an Error carrying `status` and the server's
// user-facing `message`, so callers can show it directly.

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

export const listContractors = ({ page = 1, limit = 20, search = "" } = {}) => {
  const params = { page, limit };
  if (search.trim()) params.search = search.trim();
  return request({ method: "get", url: "/contractor/show", params });
};

export const getContractor = (id) =>
  request({ method: "get", url: `/contractor/${id}` });

export const createContractor = ({ name, contact, email }) =>
  request({
    method: "post",
    url: "/contractor/create",
    data: {
      name: name.trim(),
      contact: contact.replace(/\D/g, ""),
      ...(email?.trim() ? { email: email.trim() } : {}),
    },
  });

// Send only what changed. `email: ""` clears the stored email — do not strip it.
export const updateContractor = (id, changes) =>
  request({ method: "put", url: `/contractor/${id}`, data: changes });

export const deleteContractor = (id) =>
  request({ method: "delete", url: `/contractor/${id}` });

// ---- Equipment ----

// params may carry { page, limit, search, contractor_id }
export const listEquipment = ({ page = 1, limit = 20, search = "", contractor_id = "" } = {}) => {
  const params = { page, limit };
  if (search.trim()) params.search = search.trim();
  if (contractor_id) params.contractor_id = contractor_id;
  return request({ method: "get", url: "/equipment/show", params });
};

export const getEquipment = (id) =>
  request({ method: "get", url: `/equipment/${id}` });

// `payload` is already shaped with the API's snake_case keys
export const createEquipment = (payload) =>
  request({ method: "post", url: "/equipment/create", data: payload });

// Send only what changed. "" clears an optional field — do not strip it.
export const updateEquipment = (id, changes) =>
  request({ method: "put", url: `/equipment/${id}`, data: changes });

export const deleteEquipment = (id) =>
  request({ method: "delete", url: `/equipment/${id}` });

// ---- Issue requests (material issued against equipment, decided by Purchase/Admin) ----
const ISSUE = "/direct-item-issue-approval";

// params may carry { status, equipment_id, warehouseId, page, limit }
// warehouseId is honoured only for Purchase/Admin; Store is always scoped to its own warehouse.
export const listIssueRequests = ({ page = 1, limit = 20, status = "", equipment_id = "", warehouseId = "" } = {}) => {
  const params = { page, limit };
  if (status) params.status = status;
  if (equipment_id) params.equipment_id = equipment_id;
  if (warehouseId) params.warehouseId = warehouseId;
  return request({ method: "get", url: `${ISSUE}/show`, params });
};

export const getIssueRequest = (id) =>
  request({ method: "get", url: `${ISSUE}/${id}` });

// Warehouse comes from the storekeeper's token — never send it.
export const createIssueRequest = ({ equipmentId, lines, issuedToName, department, remarks, proofVideo }) =>
  request({
    method: "post",
    url: `${ISSUE}/create`,
    data: {
      equipment_id: equipmentId,
      rawMaterialIssued: lines.map((l) => ({
        rawMaterialId: l.rawMaterialId,
        quantity: Number(l.quantity),
      })),
      ...(issuedToName?.trim() ? { issuedToName: issuedToName.trim() } : {}),
      ...(department?.trim() ? { department: department.trim() } : {}),
      ...(remarks?.trim() ? { remarks: remarks.trim() } : {}),
      ...(proofVideo ? { proof_video: proofVideo } : {}),
    },
  });

export const approveIssueRequest = (id) =>
  request({ method: "put", url: `${ISSUE}/${id}/approve` });

// remarks overwrites the storekeeper's note and becomes the rejection reason
export const rejectIssueRequest = (id, remarks) =>
  request({ method: "put", url: `${ISSUE}/${id}/reject`, data: { remarks } });

// Shared upload endpoint; returns the stored path for proof_video
export const uploadFile = async (file) => {
  const form = new FormData();
  form.append("file", file);
  const body = await request({
    method: "post",
    url: "/common/uploadFile",
    data: form,
    headers: { "Content-Type": "multipart/form-data" },
  });
  const url = body?.data?.fileUrl;
  if (!url) throw new Error("Video upload failed");
  return url;
};
