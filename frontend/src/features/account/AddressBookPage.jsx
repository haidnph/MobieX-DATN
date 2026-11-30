// src/features/account/AddressBookPage.jsx
// Customer address book management using ClientAccountBlueprint & MobieX Design System.
// Map picker, auto-geocoding, and manual fallback (YC-02, D-09).

import { useCallback, useEffect, useRef, useState } from 'react'
import axiosClient from '../../api/axiosClient'
import EP from '../../api/endpoints'
import { useAuth } from '../../contexts/AuthContext'
import { useToast } from '../../contexts/ToastContext'
import { ClientAccountBlueprint } from '../../blueprints'
import { Button, Input, Modal, Card, Badge, Icon, Spinner } from '../../design-system'

export default function AddressBookPage() {
  const { user } = useAuth()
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

  // Delete dialog state
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  // ── Fetch Addresses ────────────────────────────────────────────────────────
  const fetchAddresses = useCallback(async () => {
    setLoading(true)
    try {
      const { data } = await axiosClient.get(EP.ADDRESSES)
      const list = data.data ?? data
      setAddresses(Array.isArray(list) ? list : [])
    } catch {
      showToast('Không thể tải danh sách địa chỉ.', 'error')
    } finally {
      setLoading(false)
    }
  }, [showToast])

  useEffect(() => {
    fetchAddresses()
  }, [fetchAddresses])

  // ── Forward Geocoding Search (TC-02.01 & TC-02.03) ─────────────────────────
  const handleSearchLocation = async (e) => {
    e?.preventDefault()
    if (!geoQuery.trim()) return

    const currentReqId = ++latestGeoReqId.current
    setGeoSearching(true)
    setGeoError('')
    setGeoResults([])

    try {
      const { data } = await axiosClient.get(EP.GEO_SEARCH, {
        params: { q: geoQuery.trim() },
      })
      if (currentReqId !== latestGeoReqId.current) return

      const results = data.data ?? data ?? []
      if (results.length === 0) {
        setGeoError('Không tìm thấy địa điểm phù hợp. Vui lòng nhập thủ công chi tiết bên dưới.')
      } else {
        setGeoResults(results)
      }
    } catch {
      if (currentReqId !== latestGeoReqId.current) return
      setGeoError('Lỗi dịch vụ bản đồ. Bạn có thể nhập địa chỉ chi tiết theo cách thủ công.')
    } finally {
      if (currentReqId === latestGeoReqId.current) {
        setGeoSearching(false)
      }
    }
  }

  // ── Select Geocoding Candidate ─────────────────────────────────────────────
  const handleSelectGeoCandidate = (candidate) => {
    setForm((prev) => ({
      ...prev,
      city: candidate.city || candidate.province || prev.city,
      district: candidate.district || prev.district,
      ward: candidate.ward || prev.ward,
      address_line: candidate.address_line || candidate.display_name || prev.address_line,
      latitude: Number(candidate.latitude) || prev.latitude,
      longitude: Number(candidate.longitude) || prev.longitude,
    }))
    setGeoResults([])
    setGeoQuery('')
  }

  // ── Reverse Geocoding via Lat/Lng ──────────────────────────────────────────
  const handleReverseGeocode = async (lat, lng) => {
    const currentReqId = ++latestGeoReqId.current
    setReversingGeo(true)
    try {
      const { data } = await axiosClient.get(EP.GEO_REVERSE, {
        params: { lat, lng },
      })
      if (currentReqId !== latestGeoReqId.current) return

      const geo = data.data ?? data
      if (geo) {
        setForm((prev) => ({
          ...prev,
          city: geo.city || geo.province || prev.city,
          district: geo.district || prev.district,
          ward: geo.ward || prev.ward,
          address_line: geo.address_line || prev.address_line,
          latitude: lat,
          longitude: lng,
        }))
      }
    } catch {
      // Graceful fallback
    } finally {
      if (currentReqId === latestGeoReqId.current) {
        setReversingGeo(false)
      }
    }
  }

  // ── Open Create Modal ──────────────────────────────────────────────────────
  const handleOpenCreate = () => {
    setEditingAddress(null)
    setForm({
      label: 'Nhà riêng',
      full_name: user?.name ?? '',
      phone: user?.phone ?? '',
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

  // ── Open Edit Modal ────────────────────────────────────────────────────────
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
        showToast('Cập nhật địa chỉ nhận hàng thành công!', 'success')
      } else {
        await axiosClient.post(EP.ADDRESSES, payload)
        showToast('Thêm địa chỉ nhận hàng mới thành công!', 'success')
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
      showToast('Đã đặt làm địa chỉ giao hàng mặc định.', 'success')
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
      showToast('Đã xóa địa chỉ thành công.', 'success')
      setDeleteTarget(null)
      fetchAddresses()
    } catch {
      showToast('Không thể xóa địa chỉ này.', 'error')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <ClientAccountBlueprint
      user={user}
      breadcrumbItems={[
        { label: 'Trang chủ', to: '/' },
        { label: 'Tài khoản', to: '/account/profile' },
        { label: 'Sổ địa chỉ' },
      ]}
      title="Sổ địa chỉ nhận hàng"
      subtitle="Định vị bản đồ chính xác và lưu sẵn địa chỉ giao hàng để đặt hàng siêu tốc"
      headerActions={
        <Button
          onClick={handleOpenCreate}
          variant="primary"
          size="md"
          leftIcon="add_location_alt"
        >
          Thêm địa chỉ mới
        </Button>
      }
    >
      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Spinner size="lg" />
        </div>
      ) : addresses.length === 0 ? (
        <Card className="p-12 text-center flex flex-col items-center gap-3">
          <div className="p-3 rounded-full bg-surface-container-high text-on-surface-variant">
            <Icon name="location_off" size="lg" />
          </div>
          <h3 className="text-base font-bold text-on-surface">Bạn chưa có địa chỉ nhận hàng nào</h3>
          <p className="text-xs text-on-surface-variant max-w-md">
            Thêm địa chỉ nhà riêng hoặc cơ quan để đơn hàng được giao đến đúng nơi một cách thuận tiện nhất.
          </p>
          <Button onClick={handleOpenCreate} variant="primary" size="md" className="mt-2" leftIcon="add">
            Thêm địa chỉ đầu tiên
          </Button>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {addresses.map((addr) => {
            const isDefault = Boolean(addr.is_default)
            const hasCoords = addr.latitude && addr.longitude

            return (
              <Card
                key={addr.id}
                className={[
                  'p-5 flex flex-col justify-between relative transition-all',
                  isDefault ? 'border-primary ring-1 ring-primary/30 shadow-md' : '',
                ].join(' ')}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-on-surface text-sm">{addr.full_name}</span>
                      {addr.label && (
                        <span className="text-[10px] font-semibold bg-surface-container-high px-2 py-0.5 rounded text-on-surface-variant">
                          {addr.label}
                        </span>
                      )}
                    </div>
                    {isDefault && (
                      <Badge variant="success" size="sm">
                        Mặc định
                      </Badge>
                    )}
                  </div>

                  <p className="text-xs text-primary font-medium flex items-center gap-1 mb-2">
                    <Icon name="call" size="xs" />
                    <span>{addr.phone}</span>
                  </p>

                  <p className="text-xs text-on-surface-variant leading-relaxed">
                    {addr.address_line}, {addr.ward}, {addr.district}, {addr.city}
                  </p>

                  {hasCoords && (
                    <div className="flex items-center gap-1.5 mt-2.5 text-[10px] text-secondary font-mono">
                      <Icon name="my_location" size="xs" />
                      <span>{Number(addr.latitude).toFixed(5)}, {Number(addr.longitude).toFixed(5)}</span>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between pt-4 mt-4 border-t border-outline-variant/15 text-xs">
                  <div>
                    {!isDefault && (
                      <button
                        type="button"
                        onClick={() => handleSetDefault(addr)}
                        className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                      >
                        Đặt làm mặc định
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      variant="ghost"
                      size="xs"
                      leftIcon="edit"
                      onClick={() => handleOpenEdit(addr)}
                    >
                      Sửa
                    </Button>
                    {!isDefault && (
                      <Button
                        variant="ghost"
                        size="xs"
                        leftIcon="delete"
                        className="text-error hover:bg-error/10"
                        onClick={() => setDeleteTarget(addr)}
                      >
                        Xóa
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            )
          })}
        </div>
      )}

      {/* ── Create / Edit Modal ── */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingAddress ? 'Chỉnh sửa địa chỉ nhận hàng' : 'Thêm địa chỉ nhận hàng mới'}
        size="lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Map Geocoding Search */}
          <div className="p-3.5 rounded-2xl bg-surface-container border border-outline-variant/20 space-y-2">
            <span className="text-xs font-bold text-on-surface flex items-center gap-1.5">
              <Icon name="map" size="xs" className="text-primary" />
              <span>Tìm vị trí trên bản đồ (Tự động điền)</span>
            </span>

            <div className="flex gap-2">
              <Input
                value={geoQuery}
                onChange={(e) => setGeoQuery(e.target.value)}
                placeholder="VD: Landmark 81, Vinhomes Central Park..."
                icon="search"
                className="flex-1"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    handleSearchLocation()
                  }
                }}
              />
              <Button
                type="button"
                variant="primary"
                size="md"
                onClick={handleSearchLocation}
                loading={geoSearching}
              >
                Tìm
              </Button>
            </div>

            {geoError && (
              <p className="text-xs text-error mt-1">{geoError}</p>
            )}

            {geoResults.length > 0 && (
              <div className="max-h-40 overflow-y-auto space-y-1 mt-2 border-t border-outline-variant/15 pt-2">
                {geoResults.map((item, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleSelectGeoCandidate(item)}
                    className="w-full text-left p-2 rounded-xl text-xs hover:bg-surface-container-high transition-colors flex items-start gap-2"
                  >
                    <Icon name="pin_drop" size="xs" className="text-secondary shrink-0 mt-0.5" />
                    <span className="truncate text-on-surface">{item.display_name || item.address_line}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-on-surface block mb-1">
                Tên gợi nhớ
              </label>
              <Input
                value={form.label}
                onChange={(e) => setForm((prev) => ({ ...prev, label: e.target.value }))}
                placeholder="Nhà riêng, Cơ quan..."
                icon="label"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-on-surface block mb-1">
                Họ và tên người nhận
              </label>
              <Input
                value={form.full_name}
                onChange={(e) => setForm((prev) => ({ ...prev, full_name: e.target.value }))}
                placeholder="Nguyễn Văn A"
                icon="person"
                error={errors.full_name?.[0]}
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-on-surface block mb-1">
                Số điện thoại
              </label>
              <Input
                value={form.phone}
                onChange={(e) => setForm((prev) => ({ ...prev, phone: e.target.value }))}
                placeholder="09xx xxx xxx"
                icon="call"
                error={errors.phone?.[0]}
                required
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-on-surface block mb-1">
                Tỉnh / Thành phố
              </label>
              <Input
                value={form.city}
                onChange={(e) => setForm((prev) => ({ ...prev, city: e.target.value }))}
                placeholder="Hà Nội, TP.HCM..."
                icon="apartment"
                error={errors.city?.[0]}
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-on-surface block mb-1">
                Quận / Huyện
              </label>
              <Input
                value={form.district}
                onChange={(e) => setForm((prev) => ({ ...prev, district: e.target.value }))}
                placeholder="Cầu Giấy, Bình Thạnh..."
                icon="location_city"
                error={errors.district?.[0]}
                required
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-on-surface block mb-1">
                Phường / Xã
              </label>
              <Input
                value={form.ward}
                onChange={(e) => setForm((prev) => ({ ...prev, ward: e.target.value }))}
                placeholder="Dịch Vọng Hậu, Phường 22..."
                icon="signpost"
                error={errors.ward?.[0]}
                required
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-on-surface block mb-1">
              Địa chỉ chi tiết (Số nhà, tên đường, tòa nhà)
            </label>
            <Input
              value={form.address_line}
              onChange={(e) => setForm((prev) => ({ ...prev, address_line: e.target.value }))}
              placeholder="Số 123 Đường Cầu Giấy..."
              icon="home"
              error={errors.address_line?.[0]}
              required
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-outline-variant/15">
            <Button
              type="button"
              variant="outline"
              size="md"
              onClick={() => setModalOpen(false)}
            >
              Hủy
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="md"
              loading={submitting}
              leftIcon="save"
            >
              {editingAddress ? 'Cập nhật' : 'Thêm mới'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* ── Delete Confirmation Modal ── */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Xác nhận xóa địa chỉ"
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-xs text-on-surface-variant">
            Bạn có chắc chắn muốn xóa địa chỉ nhận hàng của <strong className="text-on-surface">{deleteTarget?.full_name}</strong> ({deleteTarget?.address_line})?
          </p>
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDeleteTarget(null)}
            >
              Hủy
            </Button>
            <Button
              variant="danger"
              size="sm"
              loading={deleting}
              onClick={handleDelete}
            >
              Xác nhận xóa
            </Button>
          </div>
        </div>
      </Modal>
    </ClientAccountBlueprint>
  )
}
