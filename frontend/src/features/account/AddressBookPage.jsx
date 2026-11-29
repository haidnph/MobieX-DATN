// src/features/account/AddressBookPage.jsx
// Customer address book management: list, add, edit, delete, map picker, auto-geocoding, and manual fallback (YC-02).

import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import axiosClient from '../../api/axiosClient'
import EP from '../../api/endpoints'
import { useToast } from '../../contexts/ToastContext'
import Button from '../../components/common/Button'
import Input from '../../components/common/Input'
import Modal from '../../components/common/Modal'
import ConfirmDialog from '../../components/feedback/ConfirmDialog'
import Spinner from '../../components/common/Spinner'
import Badge from '../../components/common/Badge'

export default function AddressBookPage() {
  const { showToast } = useToast()

  const [addresses, setAddresses] = useState([])
  const [loading, setLoading] = useState(true)

  // Create / Edit Modal
  const [modalOpen, setModalOpen] = useState(false)
  const [editingAddress, setEditingAddress] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [errors, setErrors] = useState({})

  // Form State with Latitude & Longitude (YC-02, D-09)
  const [form, setForm] = useState({
    label: 'Nhà riêng',
    full_name: '',
    phone: '',
    city: 'Hà Nội',
    district: 'Cầu Giấy',
    ward: 'Dịch Vọng Hậu',
    address_line: '',
    latitude: 21.028511,
    longitude: 105.782302,
  })

  // Map & Geocoding State (YC-02)
  const [geoQuery, setGeoQuery] = useState('')
  const [geoSearching, setGeoSearching] = useState(false)
  const [geoResults, setGeoResults] = useState([])
  const [geoError, setGeoError] = useState('')
  const [reversingGeo, setReversingGeo] = useState(false)

  // Race condition guard (TC-02.03: Request ID counter to discard outdated map responses)
  const latestGeoReqId = useRef(0)

  // Delete dialog
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  // ── Fetch Addresses ────────────────────────────────────────────────────────
  const fetchAddresses = useCallback(async () => {
    setLoading(true)
    try {
      const { data } = await axiosClient.get(EP.ADDRESSES)
      const list = data.data ?? data
      setAddresses(Array.isArray(list) ? list : (list.data ?? []))
    } catch {
      showToast('Không thể tải danh sách địa chỉ.', 'error')
    } finally {
      setLoading(false)
    }
  }, [showToast])

  useEffect(() => {
    fetchAddresses()
  }, [fetchAddresses])

  // ── Geocoding Search (TC-02.01, TC-02.04) ──────────────────────────────────
  const handleGeoSearch = async (queryText) => {
    const q = (queryText ?? geoQuery).trim()
    if (!q) {
      setGeoResults([])
      return
    }

    const reqId = ++latestGeoReqId.current
    setGeoSearching(true)
    setGeoError('')

    try {
      const { data } = await axiosClient.get(EP.GEO_SEARCH, {
        params: { q },
        timeout: 8000,
      })

      // Discard stale response if a newer selection/request occurred (TC-02.03)
      if (reqId !== latestGeoReqId.current) return

      if (data?.data && Array.isArray(data.data)) {
        setGeoResults(data.data)
      } else {
        setGeoResults([])
      }
    } catch (err) {
      if (reqId !== latestGeoReqId.current) return
      setGeoResults([])
      const message =
        err.response?.data?.message ||
        'Dịch vụ bản đồ bên ngoài không phản hồi kịp. Vui lòng nhập địa chỉ thủ công bên dưới.'
      setGeoError(message)
    } finally {
      if (reqId === latestGeoReqId.current) {
        setGeoSearching(false)
      }
    }
  }

  // ── Select a location from search results (TC-02.01) ──────────────────────
  const handleSelectGeoResult = (item) => {
    // Invalidate any ongoing in-flight requests
    ++latestGeoReqId.current

    setForm((prev) => ({
      ...prev,
      city: item.city || prev.city || 'Hà Nội',
      district: item.district || prev.district || 'Cầu Giấy',
      ward: item.ward || prev.ward || 'Dịch Vọng Hậu',
      address_line: item.detail || item.name || prev.address_line,
      latitude: Number(item.lat),
      longitude: Number(item.lng),
    }))
    setGeoResults([])
    setGeoQuery('')
    setGeoError('')
  }

  // ── Reverse Geocode from Coordinates (TC-02.02, TC-02.03, TC-02.04) ──────
  const handleReverseGeocode = async (lat, lng) => {
    const targetLat = Number(lat)
    const targetLng = Number(lng)

    if (isNaN(targetLat) || isNaN(targetLng)) return

    const reqId = ++latestGeoReqId.current
    setReversingGeo(true)
    setGeoError('')

    try {
      const { data } = await axiosClient.get(EP.GEO_REVERSE, {
        params: { lat: targetLat, lng: targetLng },
        timeout: 8000,
      })

      // Discard stale response if user made a newer manual change or moved pin (TC-02.03)
      if (reqId !== latestGeoReqId.current) return

      const resData = data.data ?? data
      setForm((prev) => ({
        ...prev,
        city: resData.city || prev.city,
        district: resData.district || prev.district,
        ward: resData.ward || prev.ward,
        address_line: resData.detail || prev.address_line,
        latitude: targetLat,
        longitude: targetLng,
      }))
    } catch (err) {
      if (reqId !== latestGeoReqId.current) return
      const msg =
        err.response?.data?.message ||
        'Không thể tự động nhận diện địa chỉ từ vị trí này. Vui lòng nhập địa chỉ thủ công.'
      setGeoError(msg)
    } finally {
      if (reqId === latestGeoReqId.current) {
        setReversingGeo(false)
      }
    }
  }

  // ── Open Create / Edit ─────────────────────────────────────────────────────
  const handleOpenCreate = () => {
    setEditingAddress(null)
    setForm({
      label: 'Nhà riêng',
      full_name: '',
      phone: '',
      city: 'Hà Nội',
      district: 'Cầu Giấy',
      ward: 'Dịch Vọng Hậu',
      address_line: '',
      latitude: 21.028511,
      longitude: 105.782302,
    })
    setGeoQuery('')
    setGeoResults([])
    setGeoError('')
    setErrors({})
    setModalOpen(true)
  }

  const handleOpenEdit = (addr) => {
    setEditingAddress(addr)
    setForm({
      label: addr.label ?? 'Nhà riêng',
      full_name: addr.full_name ?? '',
      phone: addr.phone ?? '',
      city: addr.city ?? 'Hà Nội',
      district: addr.district ?? 'Cầu Giấy',
      ward: addr.ward ?? 'Dịch Vọng Hậu',
      address_line: addr.address_line ?? '',
      latitude: addr.latitude ? Number(addr.latitude) : 21.028511,
      longitude: addr.longitude ? Number(addr.longitude) : 105.782302,
    })
    setGeoQuery('')
    setGeoResults([])
    setGeoError('')
    setErrors({})
    setModalOpen(true)
  }

  // ── Submit Address ─────────────────────────────────────────────────────────
  const handleSubmit = async (e) => {
    e.preventDefault()
    setSubmitting(true)
    setErrors({})

    const payload = {
      label: form.label?.trim() || null,
      full_name: form.full_name.trim(),
      phone: form.phone.trim(),
      city: form.city.trim(),
      district: form.district.trim(),
      ward: form.ward.trim(),
      address_line: form.address_line.trim(),
      latitude: Number(form.latitude) || 21.028511,
      longitude: Number(form.longitude) || 105.782302,
    }

    try {
      if (editingAddress) {
        await axiosClient.patch(`${EP.ADDRESSES}/${editingAddress.id}`, payload)
        showToast('Cập nhật địa chỉ nhận hàng thành công!')
      } else {
        await axiosClient.post(EP.ADDRESSES, payload)
        showToast('Thêm địa chỉ nhận hàng mới thành công!')
      }
      setModalOpen(false)
      fetchAddresses()
    } catch (err) {
      if (err.response?.status === 422) {
        setErrors(err.response.data?.errors ?? {})
      } else {
        const msg = err.response?.data?.message || 'Không thể lưu địa chỉ.'
        showToast(msg, 'error')
      }
    } finally {
      setSubmitting(false)
    }
  }

  // ── Set Default Address ────────────────────────────────────────────────────
  const handleSetDefault = async (addr) => {
    try {
      await axiosClient.patch(EP.ADDRESS_DEFAULT(addr.id))
      showToast('Đã đặt làm địa chỉ giao hàng mặc định.')
      fetchAddresses()
    } catch {
      showToast('Không thể thay đổi địa chỉ mặc định.', 'error')
    }
  }

  // ── Delete Address ─────────────────────────────────────────────────────────
  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await axiosClient.delete(`${EP.ADDRESSES}/${deleteTarget.id}`)
      showToast('Đã xóa địa chỉ thành công.')
      setDeleteTarget(null)
      fetchAddresses()
    } catch {
      showToast('Không thể xóa địa chỉ này.', 'error')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 space-y-6">
      {/* Breadcrumb & Navigation */}
      <div className="flex items-center gap-2 text-sm text-outline">
        <Link to="/" className="hover:text-primary transition-colors">Trang chủ</Link>
        <span>/</span>
        <Link to="/account/profile" className="hover:text-primary transition-colors">Tài khoản</Link>
        <span>/</span>
        <span className="text-on-surface font-medium">Sổ địa chỉ</span>
      </div>

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-outline-variant/20 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-on-surface">Sổ Địa Chỉ Nhận Hàng</h1>
          <p className="text-sm text-outline mt-1">
            Định vị bản đồ chính xác và lưu sẵn địa chỉ giao hàng để đặt hàng siêu tốc
          </p>
        </div>
        <Button onClick={handleOpenCreate} variant="primary" className="flex items-center gap-2">
          <span className="material-symbols-outlined text-base">add_location_alt</span>
          Thêm địa chỉ mới
        </Button>
      </div>

      {/* Content */}
      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Spinner size="lg" />
        </div>
      ) : addresses.length === 0 ? (
        <div className="bg-surface-container rounded-2xl p-12 text-center border border-outline-variant/20 flex flex-col items-center gap-3">
          <span className="material-symbols-outlined text-5xl text-outline">location_off</span>
          <h3 className="text-lg font-semibold text-on-surface">Bạn chưa có địa chỉ nhận hàng nào</h3>
          <p className="text-sm text-outline max-w-md">
            Thêm địa chỉ nhà riêng hoặc cơ quan để đơn hàng được giao đến đúng nơi một cách thuận tiện nhất.
          </p>
          <Button onClick={handleOpenCreate} variant="primary" className="mt-2">
            Thêm địa chỉ đầu tiên
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {addresses.map((addr) => {
            const isDefault = Boolean(addr.is_default)
            const hasCoords = addr.latitude && addr.longitude

            return (
              <div
                key={addr.id}
                className={[
                  'rounded-2xl p-5 border transition-all flex flex-col justify-between bg-surface-container relative',
                  isDefault
                    ? 'border-primary ring-1 ring-primary/30 shadow-md'
                    : 'border-outline-variant/30 hover:border-outline',
                ].join(' ')}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-on-surface text-base">{addr.full_name}</span>
                      {addr.label && (
                        <span className="text-[11px] font-semibold bg-surface-container-high px-2 py-0.5 rounded text-outline">
                          {addr.label}
                        </span>
                      )}
                    </div>
                    {isDefault && (
                      <Badge variant="success" className="text-[10px]">Mặc định</Badge>
                    )}
                  </div>

                  <p className="text-sm text-on-surface-variant flex items-center gap-1.5 mb-1">
                    <span className="material-symbols-outlined text-sm text-outline">phone</span>
                    <span className="font-mono">{addr.phone}</span>
                  </p>

                  <p className="text-sm text-on-surface leading-relaxed mt-2 flex items-start gap-1.5">
                    <span className="material-symbols-outlined text-sm text-outline mt-0.5 shrink-0">pin_drop</span>
                    <span>
                      {addr.address_line}
                      {addr.ward && `, ${addr.ward}`}
                      {addr.district && `, ${addr.district}`}
                      {addr.city && `, ${addr.city}`}
                    </span>
                  </p>

                  {/* GPS Coordinates Badge (YC-02) */}
                  {hasCoords && (
                    <div className="mt-3 flex items-center gap-2 text-xs text-outline">
                      <span className="bg-surface-container-highest px-2 py-0.5 rounded font-mono text-[11px] flex items-center gap-1">
                        <span className="material-symbols-outlined text-xs text-primary">my_location</span>
                        {Number(addr.latitude).toFixed(4)}, {Number(addr.longitude).toFixed(4)}
                      </span>
                      <a
                        href={`https://www.google.com/maps?q=${addr.latitude},${addr.longitude}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-primary hover:underline flex items-center gap-0.5 text-[11px]"
                      >
                        Xem bản đồ
                        <span className="material-symbols-outlined text-xs">open_in_new</span>
                      </a>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between pt-4 mt-4 border-t border-outline-variant/15 text-xs">
                  <div>
                    {!isDefault && (
                      <button
                        type="button"
                        onClick={() => handleSetDefault(addr)}
                        className="text-primary hover:underline font-semibold"
                      >
                        Thiết lập mặc định
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => handleOpenEdit(addr)}
                      className="text-on-surface-variant hover:text-primary transition-colors flex items-center gap-0.5"
                    >
                      <span className="material-symbols-outlined text-sm">edit</span>
                      Sửa
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(addr)}
                      className="text-on-surface-variant hover:text-error transition-colors flex items-center gap-0.5"
                    >
                      <span className="material-symbols-outlined text-sm">delete</span>
                      Xóa
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Create / Edit Modal with Map & Geocoding (YC-02) */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingAddress ? 'Chỉnh sửa địa chỉ nhận hàng' : 'Thêm địa chỉ nhận hàng mới'}
        size="lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4 max-h-[80vh] overflow-y-auto pr-1">
          {/* Section 1: Map Picker & Autocomplete Search (YC-02) */}
          <div className="p-4 bg-surface-container-low rounded-xl border border-outline-variant/20 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-on-surface flex items-center gap-1.5">
                <span className="material-symbols-outlined text-primary text-base">explore</span>
                Chọn vị trí trên bản đồ & Tự động nhận diện
              </span>
              <span className="text-xs text-outline">Việt Nam</span>
            </div>

            {/* Location Search Bar */}
            <div className="relative">
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <input
                    type="text"
                    value={geoQuery}
                    onChange={(e) => setGeoQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        handleGeoSearch()
                      }
                    }}
                    placeholder="Tìm địa điểm, tòa nhà, tên đường (ví dụ: Keangnam, Dịch Vọng Hậu...)"
                    className="w-full bg-surface-container border border-outline-variant/40 rounded-xl px-3 py-2 text-sm text-on-surface focus:outline-none focus:border-primary pl-9"
                  />
                  <span className="material-symbols-outlined absolute left-2.5 top-2.5 text-outline text-base">
                    search
                  </span>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleGeoSearch()}
                  loading={geoSearching}
                  className="shrink-0 text-xs px-3"
                >
                  Tìm kiếm
                </Button>
              </div>

              {/* Suggestions Dropdown */}
              {geoResults.length > 0 && (
                <div className="absolute z-20 left-0 right-0 top-full mt-1 bg-surface-container border border-outline-variant/30 rounded-xl shadow-xl max-h-56 overflow-y-auto divide-y divide-outline-variant/10">
                  {geoResults.map((item, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleSelectGeoResult(item)}
                      className="w-full text-left p-3 hover:bg-surface-container-high transition-colors flex items-start gap-2.5"
                    >
                      <span className="material-symbols-outlined text-primary text-base mt-0.5 shrink-0">
                        location_on
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-on-surface truncate">{item.name}</p>
                        <p className="text-xs text-outline truncate">{item.detail}</p>
                        <div className="flex items-center gap-2 mt-1 text-[11px] text-primary">
                          <span>{item.ward || ''}</span>
                          <span>•</span>
                          <span>{item.district || ''}</span>
                          <span>•</span>
                          <span>{item.city || ''}</span>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Error / Fallback Notice (TC-02.04) */}
            {geoError && (
              <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-xs text-amber-700 dark:text-amber-300 flex items-start gap-2">
                <span className="material-symbols-outlined text-base shrink-0 mt-0.5">info</span>
                <div>
                  <p className="font-semibold">Bổ sung thủ công:</p>
                  <p>{geoError}</p>
                </div>
              </div>
            )}

            {/* Interactive Map Preview & Pin Display */}
            <div className="relative rounded-xl overflow-hidden border border-outline-variant/20 bg-surface-container-highest h-44 sm:h-52 flex items-center justify-center">
              <iframe
                title="Bản đồ định vị địa chỉ"
                className="w-full h-full pointer-events-auto border-0"
                src={`https://www.openstreetmap.org/export/embed.html?bbox=${Number(form.longitude) - 0.005}%2C${Number(form.latitude) - 0.005}%2C${Number(form.longitude) + 0.005}%2C${Number(form.latitude) + 0.005}&layer=mapnik&marker=${form.latitude}%2C${form.longitude}`}
              />

              {/* Pin Coordinates Indicator Overlay */}
              <div className="absolute top-2 left-2 bg-surface/90 backdrop-blur-sm px-2.5 py-1 rounded-lg border border-outline-variant/30 text-[11px] font-mono text-on-surface shadow-sm flex items-center gap-1.5">
                <span className="material-symbols-outlined text-xs text-primary">pin_drop</span>
                <span>Lat: {Number(form.latitude).toFixed(4)}</span>
                <span>Lng: {Number(form.longitude).toFixed(4)}</span>
                {reversingGeo && <Spinner size="xs" />}
              </div>

              {/* Quick Preset Buttons for Major Vietnam Hubs */}
              <div className="absolute bottom-2 right-2 flex gap-1.5 bg-surface/90 backdrop-blur-sm p-1 rounded-lg border border-outline-variant/30 shadow-sm text-[11px]">
                <button
                  type="button"
                  onClick={() => handleReverseGeocode(21.0285, 105.7823)}
                  className="px-2 py-0.5 rounded hover:bg-surface-container text-on-surface"
                >
                  Hà Nội
                </button>
                <button
                  type="button"
                  onClick={() => handleReverseGeocode(10.7769, 106.7009)}
                  className="px-2 py-0.5 rounded hover:bg-surface-container text-on-surface"
                >
                  TP.HCM
                </button>
                <button
                  type="button"
                  onClick={() => handleReverseGeocode(16.0544, 108.2022)}
                  className="px-2 py-0.5 rounded hover:bg-surface-container text-on-surface"
                >
                  Đà Nẵng
                </button>
              </div>
            </div>
          </div>

          {/* Section 2: Contact Information */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Họ và tên người nhận *"
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              placeholder="Ví dụ: Nguyễn Văn A"
              error={errors.full_name?.[0]}
              required
            />
            <Input
              label="Số điện thoại liên hệ *"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="Ví dụ: 0912345678 hoặc +84912345678"
              error={errors.phone?.[0]}
              required
            />
          </div>

          {/* Section 3: Administrative Hierarchy (D-09 & TC-02.07) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              label="Tỉnh / Thành phố *"
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
              placeholder="Hà Nội, TP Hồ Chí Minh..."
              error={errors.city?.[0]}
              required
            />
            <Input
              label="Quận / Huyện *"
              value={form.district}
              onChange={(e) => setForm({ ...form, district: e.target.value })}
              placeholder="Cầu Giấy, Quận 1..."
              error={errors.district?.[0]}
              required
            />
            <Input
              label="Phường / Xã *"
              value={form.ward}
              onChange={(e) => setForm({ ...form, ward: e.target.value })}
              placeholder="Dịch Vọng Hậu, Bến Nghé..."
              error={errors.ward?.[0]}
              required
            />
          </div>

          {/* Section 4: Detailed Address */}
          <Input
            label="Địa chỉ chi tiết (Số nhà, ngõ, tên đường) *"
            value={form.address_line}
            onChange={(e) => setForm({ ...form, address_line: e.target.value })}
            placeholder="Số 10 Phạm Hùng, Tòa nhà Keangnam"
            error={errors.address_line?.[0]}
            required
          />

          {/* Section 5: Coordinates Manual Fallback (D-09) */}
          <div className="grid grid-cols-2 gap-3 text-xs">
            <Input
              label="Tọa độ Vĩ độ (Lat: 8.0 - 24.0) *"
              type="number"
              step="0.000001"
              value={form.latitude}
              onChange={(e) => setForm({ ...form, latitude: e.target.value })}
              error={errors.latitude?.[0]}
              required
            />
            <Input
              label="Tọa độ Kinh độ (Lng: 102.0 - 110.0) *"
              type="number"
              step="0.000001"
              value={form.longitude}
              onChange={(e) => setForm({ ...form, longitude: e.target.value })}
              error={errors.longitude?.[0]}
              required
            />
          </div>

          {/* Section 6: Address Label */}
          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium text-on-surface-variant">Loại địa chỉ</label>
            <div className="flex gap-4 mt-1">
              {['Nhà riêng', 'Văn phòng / Cơ quan'].map((lbl) => (
                <label key={lbl} className="flex items-center gap-2 text-sm text-on-surface cursor-pointer">
                  <input
                    type="radio"
                    name="addressLabel"
                    checked={form.label === lbl}
                    onChange={() => setForm({ ...form, label: lbl })}
                    className="accent-primary"
                  />
                  {lbl}
                </label>
              ))}
            </div>
          </div>

          {/* Overall error */}
          {errors.address && (
            <p className="text-xs text-error font-medium">{errors.address[0]}</p>
          )}

          {/* Buttons */}
          <div className="flex justify-end gap-3 pt-3 border-t border-outline-variant/10">
            <Button type="button" variant="ghost" onClick={() => setModalOpen(false)} disabled={submitting}>
              Hủy
            </Button>
            <Button type="submit" variant="primary" loading={submitting}>
              {editingAddress ? 'Lưu thay đổi' : 'Thêm địa chỉ'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Xác nhận xóa địa chỉ"
        message={`Bạn có chắc muốn xóa địa chỉ của người nhận "${deleteTarget?.full_name}"?`}
        confirmText="Xóa địa chỉ"
        variant="error"
        loading={deleting}
      />
    </div>
  )
}
