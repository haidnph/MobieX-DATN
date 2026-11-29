// src/design-system/tokens.js
// MobieX Cybernetic Vanguard Design Tokens
// Material Design 3 + Plus Jakarta Sans + Modern Tech Minimalism

export const TOKENS = {
  brand: {
    name: 'MobieX',
    tagline: 'Flagship Mobile & High-Precision Hardware',
    fontFamily: '"Plus Jakarta Sans", system-ui, -apple-system, sans-serif',
  },

  breakpoints: {
    sm: '640px',
    md: '768px',
    lg: '1024px',
    xl: '1280px',
    '2xl': '1440px',
  },

  colors: {
    dark: {
      background: '#0b1326',
      surface: '#0b1326',
      surfaceDim: '#0b1326',
      surfaceBright: '#31394d',
      surfaceContainerLowest: '#060e20',
      surfaceContainerLow: '#131b2e',
      surfaceContainer: '#171f33',
      surfaceContainerHigh: '#222a3d',
      surfaceContainerHighest: '#2d3449',
      onBackground: '#dae2fd',
      onSurface: '#dae2fd',
      onSurfaceVariant: '#c2c6d6',
      outline: '#8c909f',
      outlineVariant: '#424754',
      primary: '#adc6ff',
      onPrimary: '#002e6a',
      primaryContainer: '#4d8eff',
      onPrimaryContainer: '#00285d',
      secondary: '#4ae176',
      onSecondary: '#003915',
      secondaryContainer: '#00b954',
      onSecondaryContainer: '#004119',
      error: '#ffb4ab',
      onError: '#690005',
      errorContainer: '#93000a',
      onErrorContainer: '#ffdad6',
    },
    light: {
      background: '#f8fafc',
      surface: '#ffffff',
      surfaceDim: '#f1f5f9',
      surfaceBright: '#ffffff',
      surfaceContainerLowest: '#ffffff',
      surfaceContainerLow: '#f8fafc',
      surfaceContainer: '#f1f5f9',
      surfaceContainerHigh: '#e2e8f0',
      surfaceContainerHighest: '#cbd5e1',
      onBackground: '#0f172a',
      onSurface: '#0f172a',
      onSurfaceVariant: '#475569',
      outline: '#64748b',
      outlineVariant: '#e2e8f0',
      primary: '#1d4ed8',
      onPrimary: '#ffffff',
      primaryContainer: '#dbeafe',
      onPrimaryContainer: '#1e40af',
      secondary: '#16a34a',
      onSecondary: '#ffffff',
      secondaryContainer: '#dcfce7',
      onSecondaryContainer: '#15803d',
      error: '#ef4444',
      onError: '#ffffff',
      errorContainer: '#fee2e2',
      onErrorContainer: '#991b1b',
    },
  },

  statusMap: {
    // Order & Delivery statuses
    pending: { label: 'Chờ xử lý', variant: 'warning', icon: 'pending_actions' },
    confirmed: { label: 'Đã xác nhận', variant: 'info', icon: 'task_alt' },
    processing: { label: 'Đang chuẩn bị', variant: 'info', icon: 'package_2' },
    shipping: { label: 'Đang giao', variant: 'warning', icon: 'local_shipping' },
    received: { label: 'Đã nhận hàng', variant: 'info', icon: 'inventory' },
    delivered: { label: 'Giao thành công', variant: 'success', icon: 'check_circle' },
    cancelled: { label: 'Đã hủy', variant: 'error', icon: 'cancel' },
    returned: { label: 'Đã trả hàng', variant: 'neutral', icon: 'assignment_return' },

    // Payment statuses
    paid: { label: 'Đã thanh toán', variant: 'success', icon: 'paid' },
    unpaid: { label: 'Chưa thanh toán', variant: 'warning', icon: 'hourglass_empty' },
    refunded: { label: 'Đã hoàn tiền', variant: 'neutral', icon: 'currency_exchange' },

    // Stock & Inventory
    in_stock: { label: 'Còn hàng', variant: 'success', icon: 'check_circle' },
    low_stock: { label: 'Sắp hết hàng', variant: 'warning', icon: 'warning' },
    out_of_stock: { label: 'Hết hàng', variant: 'error', icon: 'block' },

    // User status
    active: { label: 'Hoạt động', variant: 'success', icon: 'verified' },
    inactive: { label: 'Tạm khóa', variant: 'error', icon: 'lock' },
  },

  radii: {
    xs: '0.25rem',  // 4px - micro tags, checkboxes
    sm: '0.375rem', // 6px - badges
    md: '0.5rem',   // 8px - buttons, inputs
    lg: '0.75rem',  // 12px - cards, table containers
    xl: '1rem',     // 16px - modals, bottom docks
    '2xl': '1.5rem', // 24px - hero cards
    full: '9999px', // spec pills, avatars, rounded pills
  },
}
