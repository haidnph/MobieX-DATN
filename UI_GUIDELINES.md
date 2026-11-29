# MOBIEX UI FOUNDATION — TEMPLATE-FIRST DEVELOPMENT GUIDELINES
**Document Version:** 1.0.0 (Production Standard)  
**Target Audience:** Frontend Architects, Engineers, and AI Agents (Claude, ChatGPT, Cursor, Gemini, Copilot)  
**Core Directive:** **Mọi tính năng mới của MobieX BẮT BUỘC phải được triển khai từ Template, Page Blueprint và Component có sẵn trong Design System. NGHIÊM CẤM AI và Developer tự tiện thiết kế lại giao diện tùy ý trong từng yêu cầu.**

---

## 1. CÔNG NGHỆ VÀ NGUYÊN TẮC THIẾT KẾ ĐỊNH HƯỚNG

- **Core Engine:** React 19 + Vite 8 + Tailwind CSS v4.
- **Admin Portal Architecture:** Chuẩn hóa theo kiến trúc **TailAdmin React Pro** (Clean collapsible navigation, KPI StatCards, DataTables với phân loại đa tiêu chí, drawer bộ lọc nâng cao, trang chi tiết bất đối xứng 2/3 + 1/3, thanh action sticky đáy trang).
- **Client Storefront Architecture:** Chuẩn hóa theo kiến trúc **Flowbite Pro E-Commerce** (Header thông minh, banner Cybernetic Vanguard, bộ lọc faceted đa tầng, thẻ sản phẩm telemetry, drawer giỏ hàng, stepper thanh toán).
- **Shipper Portal Architecture:** Layout chuyên biệt cho thiết bị di động (**Mobile-First touch targets ≥ 48px**, thanh telemetry trạng thái ca làm việc, bản đồ điều hướng 1-chạm, gọi khách 1-chạm, bảng cập nhật kết quả giao POD).
- **Typography:** `Plus Jakarta Sans` (weights: 400, 500, 600, 700, 800) với `tabular-nums` cho số liệu tiền tệ & SKU.
- **Icon System:** `Material Symbols Outlined` chuẩn hóa tự động bọc thẻ chống lỗi dịch bởi Google Translate (`translate="no"` / `.notranslate`).
- **Backend Integrity:** Giữ nguyên 100% Backend Laravel, RESTful endpoints (`/api`), và hệ thống phân quyền Spatie RBAC.

---

## 2. DESIGN SYSTEM & DESIGN TOKENS

Toàn bộ tokens được định nghĩa trong `src/design-system/tokens.js` và đồng bộ trong `src/index.css`.

### 2.1. Bảng màu Cybernetic Vanguard

| Token | Dark Mode (Default) | Light Mode | Ý nghĩa sử dụng |
| :--- | :--- | :--- | :--- |
| `primary` | `#adc6ff` | `#1d4ed8` | Electric Blue: Tương tác chính, CTA, link, active states |
| `primary-container` | `#4d8eff` | `#dbeafe` | Nền nút bấm, active tab pills, badge chọn |
| `secondary` | `#4ae176` | `#16a34a` | Neon Green Telemetry: Còn hàng, thành công, tiền COD |
| `secondary-container`| `#00b954` | `#dcfce7` | Nền nhãn stock, doanh thu tích cực |
| `background` | `#0b1326` | `#f8fafc` | Nền canvas toàn bộ ứng dụng |
| `surface-container-low` | `#131b2e` | `#f8fafc` | Khung input, ô tìm kiếm |
| `surface-container` | `#171f33` | `#f1f5f9` | Thân Card, khối bảng DataTable |
| `surface-container-high`| `#222a3d` | `#e2e8f0` | Thẻ header bảng, chip inactive, nút ghost |
| `on-surface` | `#dae2fd` | `#0f172a` | Chữ tiêu đề, giá tiền, dữ liệu chính |
| `on-surface-variant`| `#c2c6d6` | `#475569` | Chữ phụ đề, nhãn phụ, ngày tháng |
| `outline-variant` | `#424754` | `#e2e8f0` | Viền ngăn cách giữa các dòng, viền card |
| `error` | `#ffb4ab` | `#ef4444` | Trạng thái lỗi, hủy đơn, cảnh báo nguy hiểm |

### 2.2. Đường cong bo góc (Surgical Soft Geometry)
- `rounded-md` / `rounded-lg` (6px - 8px): Nút bấm, ô nhập liệu input/select.
- `rounded-2xl` (16px): Thẻ Card, bảng DataTable, Modal dialog, Drawer.
- `rounded-full` (9999px): Hardware Spec Pills ("5G", "120Hz"), status badges, avatar.

---

## 3. DANH MỤC THƯ VIỆN COMPONENT DÙNG CHUNG (`src/design-system`)

Mọi file React mới **CHỈ ĐƯỢC PHÉP** import component từ `src/design-system`:

```jsx
import {
  Button,
  Input,
  Select,
  Textarea,
  Checkbox,
  Radio,
  Switch,
  Badge,
  SpecPill,
  GlowBadge,
  Card,
  CardHeader,
  CardBody,
  CardFooter,
  StatCard,
  Modal,
  Drawer,
  ConfirmModal,
  Alert,
  Dropdown,
  DataTable,
  Spinner,
  Skeleton,
  EmptyState,
  ErrorState,
  Breadcrumb,
  Tabs,
  Pagination,
  Icon,
} from '@/design-system' // hoặc relative path '../../design-system'
```

### 3.1. Nút bấm (`Button`)
```jsx
// Biến thể chuẩn:
<Button variant="primary" leftIcon="add">Thêm mới</Button>
<Button variant="secondary" leftIcon="check">Đồng ý</Button>
<Button variant="outline" leftIcon="download">Xuất file</Button>
<Button variant="ghost" leftIcon="close">Hủy bỏ</Button>
<Button variant="danger" leftIcon="delete">Xóa vĩnh viễn</Button>
<Button variant="primary" loading={isSubmitting}>Đang xử lý...</Button>
```

### 3.2. Form Fields (`Input`, `Select`, `Textarea`, `Checkbox`, `Switch`)
```jsx
<Input
  label="Tên sản phẩm"
  required
  icon="phone_iphone"
  value={name}
  onChange={(e) => setName(e.target.value)}
  error={errors.name}
/>

<Select
  label="Trạng thái đơn hàng"
  value={status}
  onChange={(e) => setStatus(e.target.value)}
  options={[
    { value: 'pending', label: 'Chờ xử lý' },
    { value: 'delivered', label: 'Đã giao' },
  ]}
/>

<Switch
  label="Bật nhận đơn hàng tự động"
  checked={autoAssign}
  onChange={setAutoAssign}
/>
```

### 3.3. Thẻ thống kê TailAdmin Pro (`StatCard`)
```jsx
<StatCard
  title="Doanh thu hôm nay"
  value="128.500.000đ"
  icon="payments"
  iconColor="primary"
  change={14.8}
  changeType="increase"
  caption="so với hôm qua"
/>
```

### 3.4. Bảng dữ liệu chuẩn hóa (`DataTable`)
```jsx
<DataTable
  columns={[
    { key: 'order_code', header: 'Mã đơn', sortable: true },
    { key: 'customer', header: 'Khách hàng', render: (row) => row.user?.name },
    { key: 'total', header: 'Tổng tiền', align: 'right', render: (row) => formatCurrencyVND(row.total) },
    { key: 'status', header: 'Trạng thái', align: 'center', render: (row) => <Badge variant="info">{row.status}</Badge> }
  ]}
  data={orders}
  loading={loading}
  selectable
  selectedKeys={selectedIds}
  onSelectRow={handleSelectRow}
  onSelectAll={handleSelectAll}
  currentPage={page}
  lastPage={lastPage}
  total={total}
  onPageChange={setPage}
/>
```

---

## 4. DANH MỤC PAGE BLUEPRINTS (`src/blueprints`)

Khi tạo một trang mới, Developer & AI **BẮT BUỘC** phải chọn 1 blueprint tương ứng và lắp ghép dữ liệu vào các slots có sẵn.

### 4.1. Admin Blueprints
1. **`AdminDashboardBlueprint`**: Bố cục trang tổng quan hệ thống.
   - Header + Bộ chọn thời gian.
   - Lưới 4 thẻ StatCard.
   - 2 cột: Biểu đồ doanh thu 2/3 + Bảng xếp hạng bán chạy 1/3.
   - Bảng đơn hàng gần đây.
2. **`AdminDataListBlueprint`**: Bố cục trang danh sách quản lý dữ liệu (Đơn hàng, Sản phẩm, Khách hàng, Mã giảm giá, Banner).
   - Breadcrumb + Tiêu đề + Nút Tạo mới.
   - Thanh Tab trạng thái.
   - Bộ tìm kiếm + Bộ lọc mở rộng + Chip bộ lọc đang chọn có nút xóa.
   - Thanh nổi Bulk Action khi chọn nhiều hàng.
   - DataTable có phân trang và skeleton khi tải.
   - Drawer bộ lọc trượt trên thiết bị di động.
3. **`AdminDetailPageBlueprint`**: Bố cục trang chi tiết dữ liệu (Chi tiết đơn hàng, Khách hàng).
   - Thanh điều hướng quay lại danh sách.
   - Tiêu đề + Mã ID Badge + Trạng thái Badge + Nút In/Sửa.
   - Cột trái 2/3: Thông tin chi tiết, bảng sản phẩm, lịch sử xử lý.
   - Cột phải 1/3: Thẻ khách hàng, thẻ phân công shipper, trạng thái thanh toán.
4. **`AdminFormBlueprint`**: Bố cục trang tạo mới / chỉnh sửa biểu mẫu.
   - Cột trái 2/3: Các trường dữ liệu chính (Tên, mô tả, thông số).
   - Cột phải 1/3: Trạng thái xuất bản, chọn danh mục, tải ảnh đại diện.
   - **Thanh Action Bar ghim đáy màn hình (Sticky Bottom)**: Nút Hủy và Nút Lưu thay đổi.
5. **`AdminSettingsBlueprint`**: Bố cục cài đặt hệ thống với menu tab dọc.
6. **`AdminAnalyticsBlueprint`**: Bố cục báo cáo & xuất số liệu kế toán.

### 4.2. Client Blueprints
1. **`ClientHomepageBlueprint`**: Trang chủ Cybernetic Vanguard, flash sale, danh mục, sản phẩm nổi bật.
2. **`ClientProductListBlueprint`**: Danh sách sản phẩm e-commerce với sidebar lọc thương hiệu, cấu hình phần cứng (SpecPills), mức giá và drawer trên mobile.
3. **`ClientProductDetailBlueprint`**: Chi tiết sản phẩm với gallery thumbnail, hộp mua hàng, trạng thái kho stock telemetry, tabs thông số kỹ thuật và dock mua ngay sticky trên mobile.
4. **`ClientCartBlueprint`**: Giỏ hàng 2/3 danh sách món + 1/3 tóm tắt đơn và mã giảm giá voucher.
5. **`ClientCheckoutBlueprint`**: Stepper thanh toán (Địa chỉ -> Vận chuyển -> Phương thức TT -> Duyệt đơn).
6. **`ClientAccountBlueprint`**: Quản lý tài khoản cá nhân, sổ địa chỉ và lịch sử đơn hàng.

### 4.3. Shipper Blueprints & Layout
1. **`ShipperMobileLayout`**: Khung ứng dụng di động cho nhân viên giao vận, thanh telemetry ca làm việc (Online/Offline), bottom navigation 4 tab cảm ứng chạm lớn.
2. **`ShipperDashboardBlueprint`**: Bảng điều khiển ca giao hàng, số liệu đơn cần giao, tổng tiền COD cần thu, thẻ đơn giao ưu tiên tiếp theo với nút gọi khách và bản đồ 1-chạm.
3. **`ShipperAssignedOrdersBlueprint`**: Danh sách đơn hàng được phân công theo tab: Cần giao, Thành công, Thất bại.
4. **`ShipperDeliveryDetailBlueprint`**: Chi tiết đơn giao hàng, thông tin người nhận, kiện hàng, tiền COD.
5. **`ShipperStatusUpdateBlueprint`**: Bottom sheet / Modal cập nhật trạng thái đơn (Giao thành công, Hẹn giao lại, Không nghe máy, Khách hủy) kèm chụp ảnh giao hàng (POD).

---

## 5. BÁO CÁO MINH CHỨNG TRƯỚC VÀ SAU KHI DÙNG BLUEPRINT

| Hạng mục so sánh | Cách làm cũ (Manual Scratch) | Cách làm mới (Template-First Blueprint) | Cải thiện đạt được |
| :--- | :--- | :--- | :--- |
| **Số dòng code mỗi trang quản trị** | ~660 dòng code rải rác | ~220 dòng code khai báo cấu hình | **Giảm 66% boilerplate code** |
| **Tính nhất quán giao diện** | Mỗi dev/AI tự viết table, modal, button khác nhau | 100% dùng chung Button, Input, DataTable, Badge chuẩn | **Nhất quán 100% thương hiệu** |
| **Thời gian triển khai trang mới** | 4 - 8 giờ / trang | 30 - 45 phút / trang | **Tăng tốc độ phát triển gấp 5 lần** |
| **Xử lý Responsive (Mobile/Tablet)** | Dễ tràn bảng, thiếu drawer lọc | DataTable tự động cuộn mượt, Drawer tự mở trên mobile | **Không vỡ giao diện trên mọi màn hình** |
| **Dark / Light Mode** | Đôi chỗ bị chói hoặc chữ tối màu khó đọc | Hệ thống tokens 2 chế độ tự động đảo màu đồng bộ | **100% tương thích cả 2 chế độ** |
| **Chống lỗi dịch Google Translate** | Icon Material Symbols bị dịch thành tiếng Việt làm mất icon | Tự động bọc `notranslate` + `translate="no"` | **Không bao giờ mất icon** |

---

## 6. HƯỚNG DẪN KIỂM THỬ GIAO DIỆN

Trước khi bàn giao bất kỳ trang hoặc thành phần mới nào, thực hiện kiểm tra:
1. `npm run build`: Phải biên dịch thành công 100%, không cảnh báo import lỗi.
2. `npm test`: Toàn bộ 30 test suite và 176+ tests phải pass.
3. Kiểm tra hiển thị tại 3 breakpoint:
   - **Mobile (375px - 430px)**: Thanh menu hoặc drawer mở trơn tru, không có phần tử nào bị tràn chiều ngang.
   - **Tablet (768px - 1024px)**: Lưới 2 cột căn chỉnh ngay ngắn.
   - **Desktop (1440px+)**: Bố cục bám khung max-w-[1440px], không kéo giãn méo mó.
