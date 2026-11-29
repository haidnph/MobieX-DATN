// src/blueprints/admin/AdminSettingsBlueprint.jsx
// Standardized Admin Settings Page Blueprint with vertical/horizontal section navigation.

import Card, { CardHeader, CardBody, CardFooter } from '../../design-system/Card'
import Button from '../../design-system/Button'
import Icon from '../../design-system/Icon'
import Alert from '../../design-system/Alert'

/**
 * @param {{
 *   title?: string,
 *   subtitle?: string,
 *   sections: Array<{ key: string, label: string, icon?: string }>,
 *   activeSection: string,
 *   onSectionChange: (key: string) => void,
 *   onSave?: () => void,
 *   saving?: boolean,
 *   savedMessage?: string,
 *   children: React.ReactNode,
 * }} props
 */
export default function AdminSettingsBlueprint({
  title = 'Cài đặt hệ thống',
  subtitle = 'Quản lý thông số cửa hàng, bảo mật, thanh toán và thông báo',
  sections = [],
  activeSection,
  onSectionChange,
  onSave,
  saving = false,
  savedMessage,
  children,
}) {
  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <div>
        <h1 className="text-xl sm:text-2xl font-extrabold text-on-surface tracking-tight">
          {title}
        </h1>
        {subtitle && (
          <p className="text-xs sm:text-sm text-on-surface-variant mt-1">
            {subtitle}
          </p>
        )}
      </div>

      {savedMessage && (
        <Alert variant="success" title="Đã cập nhật">
          {savedMessage}
        </Alert>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Navigation Sidebar */}
        <div className="lg:col-span-1 space-y-1">
          <nav className="bg-surface-container rounded-2xl border border-outline-variant/20 p-2 space-y-1">
            {sections.map((sec) => {
              const isActive = sec.key === activeSection

              return (
                <button
                  key={sec.key}
                  type="button"
                  onClick={() => onSectionChange(sec.key)}
                  className={[
                    'w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer text-left',
                    isActive
                      ? 'bg-primary-container text-on-primary-container shadow-xs'
                      : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high',
                  ].join(' ')}
                >
                  {sec.icon && <Icon name={sec.icon} size="sm" />}
                  <span>{sec.label}</span>
                </button>
              )
            })}
          </nav>
        </div>

        {/* Settings Content */}
        <div className="lg:col-span-3 space-y-6">
          {children}

          {onSave && (
            <div className="flex justify-end pt-2">
              <Button
                variant="primary"
                size="md"
                loading={saving}
                onClick={onSave}
                leftIcon="save"
              >
                Lưu cấu hình
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
