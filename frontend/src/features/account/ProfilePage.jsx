// src/features/account/ProfilePage.jsx
// Standardized Customer Profile Page using ClientAccountBlueprint & MobieX Design System.

import { useEffect, useState } from 'react'
import axiosClient from '../../api/axiosClient'
import EP from '../../api/endpoints'
import { useAuth } from '../../contexts/AuthContext'
import { useToast } from '../../contexts/ToastContext'
import { ClientAccountBlueprint } from '../../blueprints'
import { Button, Input, Card, Badge, Icon, Alert } from '../../design-system'

export default function ProfilePage() {
  const { user, setUser } = useAuth()
  const { showToast } = useToast()

  // Profile Form
  const [profileForm, setProfileForm] = useState({
    name: '',
    phone: '',
  })
  const [profileErrors, setProfileErrors] = useState({})
  const [updatingProfile, setUpdatingProfile] = useState(false)

  // Password Form
  const [passwordForm, setPasswordForm] = useState({
    current_password: '',
    password: '',
    password_confirmation: '',
  })
  const [passwordErrors, setPasswordErrors] = useState({})
  const [updatingPassword, setUpdatingPassword] = useState(false)

  // ── Sync Profile from User Context ──────────────────────────────────────────
  useEffect(() => {
    if (user) {
      setProfileForm({
        name: user.name ?? '',
        phone: user.phone ?? '',
      })
    }
  }, [user])

  // ── Update Profile Info ───────────────────────────────────────────────────
  const handleUpdateProfile = async (e) => {
    e.preventDefault()
    setUpdatingProfile(true)
    setProfileErrors({})

    try {
      const { data } = await axiosClient.patch(EP.PROFILE, {
        name: profileForm.name.trim(),
        phone: profileForm.phone.trim() || null,
      })
      const updatedUser = data.data?.user ?? data.data ?? data
      if (setUser) setUser(updatedUser)
      showToast('Cập nhật thông tin cá nhân thành công!', 'success')
    } catch (err) {
      if (err.response?.status === 422) {
        setProfileErrors(err.response.data?.errors ?? {})
      } else {
        const msg = err.response?.data?.message || 'Không thể cập nhật hồ sơ.'
        showToast(msg, 'error')
      }
    } finally {
      setUpdatingProfile(false)
    }
  }

  // ── Change Password ───────────────────────────────────────────────────────
  const handleChangePassword = async (e) => {
    e.preventDefault()
    setUpdatingPassword(true)
    setPasswordErrors({})

    try {
      await axiosClient.patch(EP.PROFILE_PASSWORD, {
        current_password: passwordForm.current_password,
        password: passwordForm.password,
        password_confirmation: passwordForm.password_confirmation,
      })
      showToast('Đổi mật khẩu thành công! Hãy ghi nhớ mật khẩu mới của bạn.', 'success')
      setPasswordForm({
        current_password: '',
        password: '',
        password_confirmation: '',
      })
    } catch (err) {
      if (err.response?.status === 422) {
        setPasswordErrors(err.response.data?.errors ?? {})
      } else {
        const msg = err.response?.data?.message || 'Đổi mật khẩu thất bại. Vui lòng kiểm tra lại mật khẩu cũ.'
        showToast(msg, 'error')
      }
    } finally {
      setUpdatingPassword(false)
    }
  }

  return (
    <ClientAccountBlueprint
      user={user}
      breadcrumbItems={[
        { label: 'Trang chủ', to: '/' },
        { label: 'Tài khoản', to: '/account/profile' },
        { label: 'Hồ sơ cá nhân' },
      ]}
      title="Thông tin tài khoản"
      subtitle="Quản lý thông tin liên hệ và tùy chọn bảo mật tài khoản MobieX"
    >
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* ── Card 1: Basic Information ── */}
        <Card className="p-5 sm:p-6 space-y-5">
          <div className="flex items-center gap-3 border-b border-outline-variant/15 pb-4">
            <div className="p-2 rounded-xl bg-primary-container text-on-primary-container">
              <Icon name="badge" size="sm" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-on-surface">Thông tin cá nhân</h3>
              <p className="text-xs text-on-surface-variant">Tên hiển thị và số điện thoại liên lạc</p>
            </div>
          </div>

          <form onSubmit={handleUpdateProfile} className="space-y-4">
            <div>
              <label className="text-xs font-semibold text-on-surface block mb-1.5">
                Địa chỉ Email
              </label>
              <Input
                value={user?.email || ''}
                disabled
                icon="mail"
                helperText="Email là định danh tài khoản và không thể tự thay đổi"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-on-surface block mb-1.5">
                Họ và tên
              </label>
              <Input
                value={profileForm.name}
                onChange={(e) => setProfileForm((prev) => ({ ...prev, name: e.target.value }))}
                placeholder="Nhập họ và tên..."
                icon="person"
                error={profileErrors.name?.[0]}
                required
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-on-surface block mb-1.5">
                Số điện thoại
              </label>
              <Input
                value={profileForm.phone}
                onChange={(e) => setProfileForm((prev) => ({ ...prev, phone: e.target.value }))}
                placeholder="09xx xxx xxx"
                icon="call"
                error={profileErrors.phone?.[0]}
              />
            </div>

            <div className="pt-2">
              <Button
                type="submit"
                variant="primary"
                size="md"
                leftIcon="save"
                loading={updatingProfile}
              >
                Lưu thay đổi
              </Button>
            </div>
          </form>
        </Card>

        {/* ── Card 2: Password Security ── */}
        <Card className="p-5 sm:p-6 space-y-5">
          <div className="flex items-center gap-3 border-b border-outline-variant/15 pb-4">
            <div className="p-2 rounded-xl bg-secondary-container text-on-secondary-container">
              <Icon name="lock" size="sm" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-on-surface">Đổi mật khẩu đăng nhập</h3>
              <p className="text-xs text-on-surface-variant">Bảo vệ tài khoản bằng mật khẩu an toàn</p>
            </div>
          </div>

          <form onSubmit={handleChangePassword} className="space-y-4">
            <div>
              <label className="text-xs font-semibold text-on-surface block mb-1.5">
                Mật khẩu hiện tại
              </label>
              <Input
                type="password"
                value={passwordForm.current_password}
                onChange={(e) =>
                  setPasswordForm((prev) => ({ ...prev, current_password: e.target.value }))
                }
                placeholder="••••••••"
                icon="key"
                error={passwordErrors.current_password?.[0]}
                required
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-on-surface block mb-1.5">
                Mật khẩu mới
              </label>
              <Input
                type="password"
                value={passwordForm.password}
                onChange={(e) =>
                  setPasswordForm((prev) => ({ ...prev, password: e.target.value }))
                }
                placeholder="Tối thiểu 8 ký tự"
                icon="lock_reset"
                error={passwordErrors.password?.[0]}
                required
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-on-surface block mb-1.5">
                Xác nhận mật khẩu mới
              </label>
              <Input
                type="password"
                value={passwordForm.password_confirmation}
                onChange={(e) =>
                  setPasswordForm((prev) => ({ ...prev, password_confirmation: e.target.value }))
                }
                placeholder="Nhập lại mật khẩu mới"
                icon="verified_user"
                error={passwordErrors.password_confirmation?.[0]}
                required
              />
            </div>

            <div className="pt-2">
              <Button
                type="submit"
                variant="outline"
                size="md"
                leftIcon="shield"
                loading={updatingPassword}
              >
                Cập nhật mật khẩu
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </ClientAccountBlueprint>
  )
}
