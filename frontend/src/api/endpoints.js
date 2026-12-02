// src/api/endpoints.js
// Single source of truth for all API URL constants.
// Keep in sync with backend/api.json (OpenAPI contract).

const EP = {
  // ── Auth ──────────────────────────────────────────────
  AUTH_LOGIN: '/auth/login',
  AUTH_REGISTER: '/auth/register',
  AUTH_LOGOUT: '/auth/logout',
  AUTH_ME: '/me',
  AUTH_FORGOT_PASSWORD: '/auth/forgot-password',
  AUTH_RESET_PASSWORD: '/auth/reset-password',

  // ── Catalog ───────────────────────────────────────────
  CATEGORIES: '/categories',
  BRANDS: '/brands',
  PRODUCTS: '/products',
  PRODUCT_COMPARE: '/products/compare',
  PRODUCT_DETAIL: (id) => `/products/${id}`,
  PRODUCT_REVIEWS: (id) => `/products/${id}/reviews`,
  REVIEW_UPDATE: (id) => `/reviews/${id}`,
  CATEGORY_ATTRIBUTES: (categoryId) =>
    `/categories/${categoryId}/attributes`,
  ATTRIBUTE_VALUES: (attributeId) =>
    `/attributes/${attributeId}/values`,
  // ── Banners & Homepage ───────────────────────────────────────────
  BANNERS: '/banners',
  BANNER_IMPRESSION: (id) => `/banners/${id}/impression`,
  BANNER_CLICK: (id) => `/banners/${id}/click`,
  HOMEPAGE: '/homepage',

  // ── Cart ──────────────────────────────────────────────
  CART: '/cart',
  CART_ITEMS: '/cart/items',
  CART_ITEM: (id) => `/cart/items/${id}`,
  CART_APPLY_COUPON: '/cart/apply-coupon',
  CART_CLEAR: '/cart/clear',

  // ── Addresses & Geocoding ──────────────────────────
  ADDRESSES: '/addresses',
  ADDRESS_DETAIL: (id) => `/addresses/${id}`,
  ADDRESS_DEFAULT: (id) => `/addresses/${id}/default`,
  GEO_SEARCH: '/geo/search',
  GEO_REVERSE: '/geo/reverse',

  // ── Profile ───────────────────────────────────────────
  PROFILE: '/profile',
  PROFILE_PASSWORD: '/profile/password',

  // ── Orders ────────────────────────────────────────────
  ORDERS: '/orders',
  ORDER_LOOKUP: '/orders/lookup',
  ORDER_DETAIL: (id) => `/orders/${id}`,
  ORDER_CANCEL: (id) => `/orders/${id}/cancel`,
  ORDER_CONFIRM_RECEIVED: (id) => `/orders/${id}/confirm-received`,
  ORDER_REORDER: (id) => `/orders/${id}/reorder`,

  // ── Returns & Refunds (Customer) ───────────────────────
  RETURNS: '/returns',
  RETURN_DETAIL: (id) => `/returns/${id}`,
  RETURN_SHIPPING: (id) => `/returns/${id}/shipping`,
  RETURN_SUPPLEMENT: (id) => `/returns/${id}/supplement`,
  RETURN_CANCEL: (id) => `/returns/${id}/cancel`,

  // ── Shipping ──────────────────────────────────────────
  SHIPPING_METHODS: '/shipping-methods',

  // ── Shipper Portal (YC-03) ─────────────────────────────
  SHIPPER_ORDERS: '/shipper/orders',
  SHIPPER_ORDER_DETAIL: (id) => `/shipper/orders/${id}`,
  SHIPPER_ORDER_STATUS: (id) => `/shipper/orders/${id}/status`,

  // ── Payments ──────────────────────────────────────────
  PAYMENT_CONFIG: '/payments/config',
  PAYMENT_VNPAY_CREATE: '/payments/vnpay/create',
  PAYMENT_VNPAY_RETURN: '/payments/vnpay/return',
  PAYMENT_ZALOPAY_CREATE: '/payments/zalopay/create',
  PAYMENT_ZALOPAY_RETURN: '/payments/zalopay/return',
  PAYMENT_MOMO_CREATE: '/payments/momo/create',
  PAYMENT_MOMO_RETURN: '/payments/momo/return',
  PAYMENT_BANK_CREATE: '/payments/bank-transfer/create',
  PAYMENT_BANK_CONFIRM_PAID: '/payments/bank-transfer/confirm-paid',
  PAYMENT_VERIFY_STATUS: (orderId) => `/payments/orders/${orderId}/verify-status`,

  // ── Admin: Orders ─────────────────────────────────────
  ADMIN_ORDERS: '/admin/orders',
  ADMIN_ORDER_DETAIL: (id) => `/admin/orders/${id}`,
  ADMIN_ORDER_STATUS: (id) => `/admin/orders/${id}/status`,
  ADMIN_ORDER_ASSIGN_SHIPPER: (id) => `/admin/orders/${id}/assign`,
  ADMIN_ORDER_ASSIGNMENT_HISTORY: (id) => `/admin/orders/${id}/assignment-history`,
  ADMIN_ORDER_UPDATE_RECIPIENT: (id) => `/admin/orders/${id}/recipient`,
  ADMIN_ORDER_PRINT: (id) => `/admin/orders/${id}/print`,
  ADMIN_ORDERS_BATCH_PRINT: '/admin/orders/batch-print',
  ADMIN_ORDERS_BULK_PREVIEW: '/admin/orders/bulk/preview',
  ADMIN_ORDERS_BULK_EXECUTE: '/admin/orders/bulk/execute',
  ADMIN_ORDERS_BULK_EXPORT: '/admin/orders/bulk/export',
  ADMIN_ORDERS_BULK_BATCHES: '/admin/orders/bulk/batches',
  ADMIN_ORDERS_BULK_BATCH_DETAIL: (id) => `/admin/orders/bulk/batches/${id}`,
  ADMIN_ORDERS_BULK_BATCH_RETRY: (id) => `/admin/orders/bulk/batches/${id}/retry`,
  ADMIN_ORDERS_AUTOMATION_DASHBOARD: '/admin/orders/automation/dashboard',
  ADMIN_ORDERS_AUTOMATION_RULES: '/admin/orders/automation/rules',
  ADMIN_ORDERS_AUTOMATION_RULE_UPDATE: (id) => `/admin/orders/automation/rules/${id}`,
  ADMIN_ORDERS_AUTOMATION_RULE_TOGGLE: (id) => `/admin/orders/automation/rules/${id}/toggle`,
  ADMIN_ORDERS_AUTOMATION_RULE_DRY_RUN: (id) => `/admin/orders/automation/rules/${id}/dry-run`,
  ADMIN_ORDERS_AUTOMATION_SCAN_STALE: '/admin/orders/automation/scan-stale',
  ADMIN_ORDERS_AUTOMATION_EXECUTIONS: '/admin/orders/automation/executions',
  ADMIN_ORDERS_AUDIT_LOGS: '/admin/orders/audit-logs',
  ADMIN_ORDER_VERIFY_PAYMENT: (id) => `/admin/orders/${id}/verify-payment`,
  ADMIN_CONFIRM_BANK_TRANSFER: (id) => `/admin/orders/${id}/confirm-bank-transfer`,
  ADMIN_CONFIRM_CARRIER_DELIVERY: (id) => `/admin/orders/${id}/confirm-carrier-delivery`,
  ADMIN_CONFIRM_PAYMENT_REFUND: (paymentId) => `/admin/payments/${paymentId}/confirm-refund`,
  ADMIN_REQUEST_PAYMENT_REFUND: (paymentId) => `/admin/payments/${paymentId}/refund`,
  ADMIN_REFRESH_PAYMENT_REFUND: (paymentId) => `/admin/payments/${paymentId}/refund/status`,
  ADMIN_SIMULATE_BANK_PAYMENT: '/admin/payments/bank-transfer/simulate',
  ADMIN_SIMULATE_MOMO_PAYMENT: '/admin/payments/momo/simulate',

  // ── Admin: Coupons ────────────────────────────────────
  ADMIN_COUPONS: '/admin/coupons',
  ADMIN_COUPON_DETAIL: (id) => `/admin/coupons/${id}`,
  ADMIN_FLASH_SALES: '/admin/flash-sales',
  ADMIN_FLASH_SALE_DETAIL: (id) => `/admin/flash-sales/${id}`,
  ADMIN_FLASH_SALE_PAUSE: (id) => `/admin/flash-sales/${id}/pause`,
  ADMIN_FLASH_SALE_RESUME: (id) => `/admin/flash-sales/${id}/resume`,
  ADMIN_FLASH_SALE_END: (id) => `/admin/flash-sales/${id}/end`,
  ADMIN_FLASH_SALE_VARIANTS: '/admin/flash-sales/variant-options',

  // ── Admin: Banners ────────────────────────────────────
  ADMIN_BANNERS: '/admin/banners',
  ADMIN_BANNER_DETAIL: (id) => `/admin/banners/${id}`,
  ADMIN_BANNER_UPLOAD: '/admin/banners/upload-image',

  // ── Admin: Homepage CMS ────────────────────────────────
  ADMIN_HOMEPAGE: '/admin/homepage',
  ADMIN_HOMEPAGE_SECTION: (id) => `/admin/homepage/sections/${id}`,
  ADMIN_HOMEPAGE_REORDER: '/admin/homepage/reorder',
  ADMIN_HOMEPAGE_PUBLISH: '/admin/homepage/publish',
  ADMIN_HOMEPAGE_REVERT: '/admin/homepage/revert',
  ADMIN_HOMEPAGE_RESET_DEFAULTS: '/admin/homepage/reset-defaults',
  ADMIN_HOMEPAGE_PREVIEW: '/admin/homepage/preview',
  ADMIN_HOMEPAGE_AUDIT_LOGS: '/admin/homepage/audit-logs',

  // ── Admin: Reviews ────────────────────────────────────
  ADMIN_REVIEWS: '/admin/reviews',
  ADMIN_REVIEW_STATUS: (id) => `/admin/reviews/${id}/status`,
  
  // ── Admin: Returns ────────────────────────────────────
  ADMIN_RETURNS: '/admin/returns',
  ADMIN_RETURN_DETAIL: (id) => `/admin/returns/${id}`,
  ADMIN_RETURN_APPROVE: (id) => `/admin/returns/${id}/approve`,
  ADMIN_RETURN_REQUEST_INFO: (id) => `/admin/returns/${id}/request-info`,
  ADMIN_RETURN_REJECT: (id) => `/admin/returns/${id}/reject`,
  ADMIN_RETURN_RECEIVE: (id) => `/admin/returns/${id}/receive`,
  ADMIN_RETURN_INSPECT: (id) => `/admin/returns/${id}/inspect`,
  ADMIN_RETURN_START_REFUND: (id) => `/admin/returns/${id}/start-refund`,
  ADMIN_RETURN_COMPLETE: (id) => `/admin/returns/${id}/complete`,


  // ── Admin: Dashboard ──────────────────────────────────
  ADMIN_DASHBOARD_STATS: '/admin/dashboard/stats',
  ADMIN_DASHBOARD_SUMMARY: '/admin/dashboard/summary',
  ADMIN_DASHBOARD_REVENUE_CHART: '/admin/dashboard/revenue-chart',
  ADMIN_DASHBOARD_TOP_PRODUCTS: '/admin/dashboard/top-products',
  ADMIN_DASHBOARD_ORDER_STATUS: '/admin/dashboard/order-status',

  // ── Admin: Products ───────────────────────────────────
  ADMIN_PRODUCTS: '/admin/products',
  ADMIN_CATEGORIES: '/admin/categories',
  ADMIN_BRANDS: '/admin/brands',
  ADMIN_BRAND_DEACTIVATE: (id) => `/admin/brands/${id}/deactivate`,
  ADMIN_BRAND_RESTORE: (id) => `/admin/brands/${id}/restore`,
  ADMIN_PRODUCT_DETAIL: (id) => `/admin/products/${id}`,
  ADMIN_PRODUCT_RESTORE: (id) => `/admin/products/${id}/restore`,
  ADMIN_PRODUCT_STATUS_HISTORY: (id) => `/admin/products/${id}/status-history`,
  ADMIN_PRODUCTS_BULK_STATUS: '/admin/products/bulk-status',
  ADMIN_PRODUCTS_BULK_DELETE: '/admin/products/bulk-delete',
  ADMIN_PRODUCT_VARIANTS_PREVIEW: (id) => `/admin/products/${id}/variants/preview`,
  ADMIN_PRODUCT_VARIANTS_SYNC: (id) => `/admin/products/${id}/variants`,
  ADMIN_VARIANT_DEACTIVATE: (id) => `/admin/variants/${id}/deactivate`,

  // ── Admin: Inventories ────────────────────────────────

  // ── Admin: Users & Roles ──────────────────────────────
  ADMIN_USERS: '/admin/users',
  ADMIN_USER_DETAIL: (id) => `/admin/users/${id}`,
  ADMIN_USER_CREATE: '/admin/users',
  ADMIN_USER_UPDATE: (id) => `/admin/users/${id}`,
  ADMIN_USER_PASSWORD_RESET: (id) => `/admin/users/${id}/password`,
  ADMIN_USER_STATUS: (id) => `/admin/users/${id}/status`,
  ADMIN_USER_ROLES: (id) => `/admin/users/${id}/roles`,
  ADMIN_USER_ROLE_DELETE: (id, roleSlug) => `/admin/users/${id}/roles/${roleSlug}`,
  ADMIN_ROLES: '/admin/roles',
  ADMIN_ROLE_PERMISSIONS_SYNC: (roleId) => `/admin/roles/${roleId}/permissions`,
  ADMIN_PERMISSIONS: '/admin/permissions',

  // ── Admin: Spec Definitions ───────────────────────────

  // ── Admin: Product Specifications ─────────────────────

  // ── Product Images ─────────────────────────────────────
  PRODUCT_IMAGES: '/product-images',
  PRODUCT_IMAGE_DETAIL: (id) => `/product-images/${id}`,
  PRODUCT_IMAGE_REORDER: '/product-images/reorder',
  PRODUCT_IMAGE_PRIMARY: (id) => `/product-images/${id}/primary`,
  ADMIN_PRODUCT_IMAGES: '/admin/product-images',
  ADMIN_PRODUCT_IMAGE_DETAIL: (id) => `/admin/product-images/${id}`,
  ADMIN_PRODUCT_IMAGE_REORDER: '/admin/product-images/reorder',
  ADMIN_PRODUCT_IMAGE_PRIMARY: (id) => `/admin/product-images/${id}/primary`,

  // ── Admin: Omnisearch / Command Palette ─────────────────
  ADMIN_OMNISEARCH: '/admin/omnisearch',

  // ── Admin: Trash / Recycle Bin ─────────────────────────
  ADMIN_TRASH_SUMMARY: '/admin/trash/summary',
  ADMIN_TRASH_LIST: (type) => `/admin/trash/${type}`,
  ADMIN_TRASH_RESTORE: (type, id) => `/admin/trash/${type}/${id}/restore`,
  ADMIN_TRASH_RESTORE_ALL: (type) => `/admin/trash/restore-all/${type}`,
  ADMIN_TRASH_FORCE_DELETE: (type, id) => `/admin/trash/${type}/${id}`,
  ADMIN_TRASH_EMPTY: (type) => `/admin/trash/empty/${type}`,
}

export default EP
