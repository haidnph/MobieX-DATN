// src/blueprints/admin/AdminFormBlueprint.jsx
// Standardized Admin Create/Edit Form Page Blueprint with sticky bottom actions.

import { Link } from 'react-router-dom'
import { Breadcrumb } from '../../design-system/Navigation'
import Button from '../../design-system/Button'
import Icon from '../../design-system/Icon'
import Alert from '../../design-system/Alert'
import { Skeleton, ErrorState } from '../../design-system/States'

/**
 * @param {{
 *   title: string,
 *   subtitle?: string,
 *   backTo?: string,
 *   backLabel?: string,
 *   breadcrumbItems?: Array<{ label: string, to?: string }>,
 *   onSubmit: (e: React.FormEvent) => void,
 *   submitLabel?: string,
 *   submitting?: boolean,
 *   submitDisabled?: boolean,
 *   onCancel?: () => void,
 *   cancelLabel?: string,
 *   secondaryActions?: React.ReactNode,
 *   error?: string,
 *   successMessage?: string,
 *   loading?: boolean,
 *   mainFields: React.ReactNode,
 *   sidebarFields?: React.ReactNode,
 *   children?: React.ReactNode,
 * }} props
 */
export default function AdminFormBlueprint({
  title,
  subtitle,
  backTo,
  backLabel = 'Quay lại',
  breadcrumbItems = [],
  onSubmit,
  submitLabel = 'Lưu thay đổi',
  submitting = false,
  submitDisabled = false,
  onCancel,
  cancelLabel = 'Hủy bỏ',
  secondaryActions,
  error,
  successMessage,
  loading = false,
  mainFields,
  sidebarFields,
  children,
}) {
  return (
    <form onSubmit={onSubmit} className="space-y-6 pb-24 animate-in fade-in duration-200">
      {/* ── Top Navigation & Back Link ── */}
      <div className="space-y-2">
        {breadcrumbItems.length > 0 ? (
          <Breadcrumb items={breadcrumbItems} />
        ) : backTo ? (
          <Link
            to={backTo}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline cursor-pointer"
          >
            <Icon name="arrow_back" size="xs" />
            <span>{backLabel}</span>
          </Link>
        ) : null}

        <div className="flex items-center justify-between gap-4 pt-1">
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-on-surface tracking-tight">
              {title}
            </h1>
            {subtitle && (
              <p className="text-xs text-on-surface-variant mt-0.5">
                {subtitle}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* ── Feedback Messages ── */}
      {error && (
        <Alert variant="error" title="Không thể lưu thông tin">
          {error}
        </Alert>
      )}

      {successMessage && (
        <Alert variant="success" title="Thành công">
          {successMessage}
        </Alert>
      )}

      {/* ── Form Fields Layout ── */}
      {loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <Skeleton className="h-48 w-full rounded-2xl" />
            <Skeleton className="h-64 w-full rounded-2xl" />
          </div>
          <div className="space-y-6">
            <Skeleton className="h-56 w-full rounded-2xl" />
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main 2/3 column */}
          <div className="lg:col-span-2 space-y-6">
            {mainFields}
          </div>

          {/* Sidebar 1/3 column */}
          {sidebarFields && (
            <div className="space-y-6">
              {sidebarFields}
            </div>
          )}
        </div>
      )}

      {children}

      {/* ── Sticky Bottom Action Bar ── */}
      <div className="fixed bottom-0 left-0 right-0 z-40 bg-surface-container/95 backdrop-blur-md border-t border-outline-variant/20 px-4 py-3 sm:px-8">
        <div className="max-w-[1440px] mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            {secondaryActions}
          </div>

          <div className="flex items-center gap-3">
            {onCancel ? (
              <Button
                type="button"
                variant="ghost"
                size="md"
                disabled={submitting}
                onClick={onCancel}
              >
                {cancelLabel}
              </Button>
            ) : backTo ? (
              <Link
                to={backTo}
                className="px-4 py-2 text-xs font-semibold text-on-surface-variant hover:text-on-surface transition-colors"
              >
                {cancelLabel}
              </Link>
            ) : null}

            <Button
              type="submit"
              variant="primary"
              size="md"
              loading={submitting}
              disabled={submitDisabled || submitting}
              leftIcon="check"
            >
              {submitLabel}
            </Button>
          </div>
        </div>
      </div>
    </form>
  )
}
