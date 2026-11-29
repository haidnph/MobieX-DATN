# MOBIEX AI AGENT OPERATING DIRECTIVE — TEMPLATE-FIRST DEVELOPMENT

> **DÀNH CHO TẤT CẢ CÁC AI AGENTS (Claude, Cursor, Copilot, ChatGPT, Gemini, Windsurf, v.v.):**  
> Dự án MobieX đã hoàn thiện nền tảng **UI Foundation** và **Page Blueprint Registry**.  
> **TUYỆT ĐỐI TUÂN THỦ CÁC QUY TẮC BẮT BUỘC DƯỚI ĐÂY KHI THỰC HIỆN BẤT KỲ YÊU CẦU NÀO.**

---

## 1. NGUYÊN TẮC BẤT DI BẤT DỊCH (STRICT RULES)

1. **KHÔNG TỰ VẼ LẠI GIAO DIỆN TÙY Ý:**
   - Khi có yêu cầu tạo trang mới hoặc sửa trang hiện có, AI **BẮT BUỘC** phải tra cứu trong `src/blueprints` để chọn Blueprint phù hợp:
     * **Admin Dashboard:** Dùng `AdminDashboardBlueprint`.
     * **Admin Danh sách dữ liệu:** Dùng `AdminDataListBlueprint`.
     * **Admin Chi tiết:** Dùng `AdminDetailPageBlueprint`.
     * **Admin Tạo / Sửa form:** Dùng `AdminFormBlueprint`.
     * **Admin Cài đặt:** Dùng `AdminSettingsBlueprint`.
     * **Admin Báo cáo:** Dùng `AdminAnalyticsBlueprint`.
     * **Client Trang chủ:** Dùng `ClientHomepageBlueprint`.
     * **Client Danh mục:** Dùng `ClientProductListBlueprint`.
     * **Client Chi tiết SP:** Dùng `ClientProductDetailBlueprint`.
     * **Client Giỏ hàng:** Dùng `ClientCartBlueprint`.
     * **Client Thanh toán:** Dùng `ClientCheckoutBlueprint`.
     * **Client Tài khoản / Đơn hàng:** Dùng `ClientAccountBlueprint`.
     * **Shipper Ứng dụng di động:** Dùng `ShipperMobileLayout`, `ShipperDashboardBlueprint`, `ShipperAssignedOrdersBlueprint`, `ShipperDeliveryDetailBlueprint`, `ShipperStatusUpdateBlueprint`.

2. **KHÔNG TỰ VIẾT LẠI COMPONENT ĐÃ CÓ:**
   - Toàn bộ nút bấm, ô nhập liệu, dropdown, modal, drawer, badge, alert, bảng dữ liệu, skeleton, empty state **ĐÃ CÓ SẴN** trong `src/design-system`.
   - **CẤM** tự viết `<table className="...">`, `<button className="...">`, `<input className="...">`, `<div role="dialog">` thủ công lặp đi lặp lại.
   - **CHỈ ĐƯỢC PHÉP** import:
     ```jsx
     import { Button, Input, Select, Checkbox, Switch, Badge, Card, StatCard, Modal, Drawer, DataTable, Skeleton, EmptyState, ErrorState, Breadcrumb, Tabs, Pagination, Icon } from '@/design-system'
     ```

3. **KHÔNG ĐỔI FONT, MÀU, HOẶC ICON HỆ THỐNG:**
   - Font duy nhất: `Plus Jakarta Sans`.
   - Icon duy nhất: `Material Symbols Outlined` (Dùng `<Icon name="..." />` từ design-system để tự động chống lỗi dịch).
   - Màu sắc duy nhất: Theo bảng màu Cybernetic Vanguard trong `src/design-system/tokens.js`. Không tự ý dùng các mã màu hex ngẫu nhiên như `#123456` hay `#ff00aa`.

4. **KHÔNG CÀI THÊM THƯ VIỆN GIAO DIỆN MỚI:**
   - Không cài Shadcn, MUI, Ant Design, Mantine, NextUI, Bootstrap.
   - Hệ thống đã tích hợp đủ toàn bộ component cần thiết trên nền React 19 + Tailwind CSS v4.

5. **CHỈ TẬP TRUNG VÀO NGHIỆP VỤ & DỮ LIỆU:**
   - Nhiệm vụ của AI là kết nối API backend (`axiosClient` + `endpoints.js`), xử lý logic state, validate form, bắt lỗi, và truyền props vào Blueprint và Component có sẵn.
   - Không phá vỡ API contract, không thay đổi cấu trúc backend Laravel, không làm mất phân quyền RBAC (`PermissionRoute`).

---

## 2. QUY TRÌNH THỰC HIỆN TÍNH NĂNG MỚI CHO AI AGENT

Khi nhận được yêu cầu thêm một tính năng hoặc một trang mới, AI hãy làm theo 4 bước:

1. **Bước 1: Chọn Blueprint tương ứng**
   - Xác định trang thuộc nhóm nào (Admin Data List, Admin Form, Client Catalog, Shipper...).
   - Xem file mẫu tương ứng tại `src/features/admin/exemplar/AdminOrdersExemplarPage.jsx` hoặc `src/features/catalog/exemplar/ProductCatalogExemplarPage.jsx`.

2. **Bước 2: Định nghĩa cấu trúc dữ liệu**
   - Định nghĩa `columns` nếu là DataTable.
   - Định nghĩa `tabs` nếu có phân loại trạng thái.
   - Định nghĩa `filterControls` nếu có lọc nâng cao.

3. **Bước 3: Lắp ghép vào Blueprint**
   - Truyền dữ liệu state vào các props chuẩn của Blueprint (`title`, `columns`, `data`, `loading`, `currentPage`, `lastPage`, `onPageChange`).
   - Xử lý các sự kiện `onSearchChange`, `onTabChange`, `onSelectRow`, `onSubmit`.

4. **Bước 4: Kiểm tra chất lượng (Verification Checklist)**
   - Chạy `npm test`: Đảm bảo 100% tests pass.
   - Chạy `npm run build`: Đảm bảo không có lỗi build hoặc cảnh báo import.
   - Đảm bảo hiển thị đúng trên Desktop, Tablet và Mobile.
   - Đảm bảo tương thích cả Dark Mode và Light Mode.

---

## 3. THÔNG BÁO VÀ HƯỚNG DẪN KHI PHÁT HIỆN THIẾU COMPONENT

Nếu một yêu cầu đặc thù đòi hỏi một component thực sự chưa có trong `src/design-system`:
1. Mở rộng trực tiếp component đó vào thư mục `src/design-system/`.
2. Đảm bảo hỗ trợ cả Dark và Light mode thông qua CSS variables.
3. Export component ra `src/design-system/index.js` để tái sử dụng toàn dự án.
4. Viết bổ sung unit test vào `src/__tests__/uiFoundation.test.js`.
