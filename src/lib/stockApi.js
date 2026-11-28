'use client';

function buildQuery(params = {}) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') {
      sp.set(k, String(v));
    }
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}

async function requestStock(path, options = {}) {
  const headers = {
    'X-Requested-With': 'XMLHttpRequest',
    ...(options.headers || {}),
  };
  if (options.body !== undefined && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.branchId) {
    headers['X-Branch-Id'] = options.branchId;
  }

  try {
    const res = await fetch(path, {
      method: options.method || 'GET',
      credentials: 'include',
      cache: 'no-store',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });

    const json = await res.json().catch(() => null);
    if (!res.ok || !json || json.ok === false) {
      return {
        ok: false,
        status: res.status,
        error: json?.error || {
          code: 'REQUEST_FAILED',
          message: 'Unable to complete stock request. Please try again.',
        },
      };
    }

    return {
      ok: true,
      status: res.status,
      data: json.data,
    };
  } catch {
    return {
      ok: false,
      status: 0,
      error: {
        code: 'NETWORK_ERROR',
        message: 'Network error. Please check your connection and try again.',
      },
    };
  }
}

export const stockApi = {
  getOverview(branchId) {
    return requestStock(`/api/stock/overview${buildQuery({ branchId })}`, { branchId });
  },

  listProducts(params = {}, branchId) {
    return requestStock(`/api/stock/products${buildQuery({ ...params, branchId })}`, { branchId });
  },

  getProduct(id, branchId) {
    return requestStock(`/api/stock/products/${encodeURIComponent(id)}${buildQuery({ branchId })}`, {
      branchId,
    });
  },

  createProduct(payload, branchId) {
    return requestStock('/api/stock/products', { method: 'POST', body: payload, branchId });
  },

  updateProduct(id, payload, branchId) {
    return requestStock(`/api/stock/products/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: payload,
      branchId,
    });
  },

  updateProductVariants(id, payload, branchId) {
    return requestStock(`/api/stock/products/${encodeURIComponent(id)}/variants`, {
      method: 'PUT',
      body: payload,
      branchId,
    });
  },

  archiveProduct(id, branchId) {
    return requestStock(`/api/stock/products/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      branchId,
    });
  },

  restoreProduct(id, branchId) {
    return requestStock(`/api/stock/products/${encodeURIComponent(id)}/restore`, {
      method: 'POST',
      branchId,
    });
  },

  listCategories(params = {}) {
    return requestStock(`/api/stock/categories${buildQuery(params)}`);
  },

  createCategory(payload) {
    return requestStock('/api/stock/categories', { method: 'POST', body: payload });
  },

  updateCategory(id, payload) {
    return requestStock(`/api/stock/categories/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: payload,
    });
  },

  archiveCategory(id) {
    return requestStock(`/api/stock/categories/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  assignCategoryProducts(payload) {
    return requestStock('/api/stock/categories/assign', { method: 'POST', body: payload });
  },

  listSizeSets() {
    return requestStock('/api/stock/sizes');
  },

  createSizeSet(payload) {
    return requestStock('/api/stock/sizes', { method: 'POST', body: payload });
  },

  listReceipts(params = {}) {
    return requestStock(`/api/stock/receive${buildQuery(params)}`);
  },

  receiveStock(payload, branchId) {
    return requestStock('/api/stock/receive', { method: 'POST', body: payload, branchId });
  },

  adjustStock(payload, branchId) {
    return requestStock('/api/stock/adjustments', { method: 'POST', body: payload, branchId });
  },

  listMovements(params = {}, branchId) {
    return requestStock(`/api/stock/movements${buildQuery({ ...params, branchId })}`, { branchId });
  },

  listStockCounts(branchId) {
    return requestStock(`/api/stock/counts${buildQuery({ branchId })}`, { branchId });
  },

  createStockCount(payload, branchId) {
    return requestStock('/api/stock/counts', { method: 'POST', body: payload, branchId });
  },

  listTransfers() {
    return requestStock('/api/stock/transfers');
  },

  createTransfer(payload) {
    return requestStock('/api/stock/transfers', { method: 'POST', body: payload });
  },

  listReservationsAndQuarantine(branchId) {
    return requestStock(`/api/stock/reservations${buildQuery({ branchId })}`, { branchId });
  },

  listSuppliers() {
    return requestStock('/api/stock/suppliers');
  },

  createSupplier(payload) {
    return requestStock('/api/stock/suppliers', { method: 'POST', body: payload });
  },

  listPurchaseOrders(params = {}) {
    return requestStock(`/api/stock/purchases${buildQuery(params)}`);
  },

  getPurchaseOrder(id) {
    return requestStock(`/api/stock/purchases/${encodeURIComponent(id)}`);
  },

  createPurchaseOrder(payload, branchId) {
    return requestStock('/api/stock/purchases', { method: 'POST', body: payload, branchId });
  },

  updatePurchaseOrderStatus(id, status) {
    return requestStock(`/api/stock/purchases/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: { status },
    });
  },

  listBarcodes(params = {}) {
    return requestStock(`/api/stock/barcodes${buildQuery(params)}`);
  },

  generateOrAssignBarcode(payload) {
    return requestStock('/api/stock/barcodes', { method: 'POST', body: payload });
  },

  listLabelBatches(params = {}) {
    return requestStock(`/api/stock/labels${buildQuery(params)}`);
  },

  createLabelBatch(payload, branchId) {
    return requestStock('/api/stock/labels', { method: 'POST', body: payload, branchId });
  },

  updateLabelBatch(id, payload) {
    return requestStock(`/api/stock/labels/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: payload,
    });
  },
};
