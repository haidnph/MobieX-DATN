// src/blueprints/admin/AdminDetailPageBlueprint.jsx
// Standardized Admin Detail Page Blueprint (Asymmetric 2-column TailAdmin Pro layout).

import { Link } from 'react-router-dom'
import { Breadcrumb } from '../../design-system/Navigation'
import Button from '../../design-system/Button'
import Icon from '../../design-system/Icon'
import Card, { CardHeader, CardBody } from '../../design-system/Card'
import { Skeleton, ErrorState } from '../../design-system/States'

/**
 * @param {{
 *   title: string,
 *   idBadge?: React.ReactNode,
 *   statusBadge?: React.ReactNode,
 *   backTo?: string,
 *   backLabel?: string,
 *   breadcrumbItems?: Array<{ label: string, to?: string }>,
 *   headerActions?: React.ReactNode,
 *   mainContent: React.ReactNode,
 *   sidebarContent?: React.ReactNode,
 *   loading?: boolean,
 *   error?: string,
 *   onRetry?: () => void,
 * }} props
 */
export default function AdminDetailPageBlueprint({
  title,
  idBadge,
  statusBadge,
  backTo,
  backLabel = 'Quay lại danh sách',
  breadcrumbItems = [],
  headerActions,
  mainContent,
  sidebarContent,
  loading = false,
  error,
  onRetry,
}) {
  if (error) {
    return (
      <div className="py-12">
        <ErrorState message={error} onRetry={onRetry} />
      </div>
    )
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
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

        {/* ── Header Title & Actions ── */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pt-1">
          <div className="flex items-center gap-3 flex-wrap">
            {backTo && (
              <Link
                to={backTo}
                className="p-2 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface-variant hover:text-on-surface transition-colors"
                title={backLabel}
              >
                <Icon name="arrow_back" size="sm" />
              </Link>
            )}

            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-extrabold text-on-surface tracking-tight">
                  {title}
                </h1>
                {idBadge}
                {statusBadge}
              </div>
            </div>
          </div>

          {headerActions && (
            <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
              {headerActions}
            </div>
          )}
        </div>
      </div>

      {/* ── Content Layout ── */}
      {loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <Card className="p-6">
              <Skeleton className="h-40 w-full rounded-xl" />
            </Card>
            <Card className="p-6">
              <Skeleton className="h-60 w-full rounded-xl" />
            </Card>
          </div>
          <div className="space-y-6">
            <Card className="p-6">
              <Skeleton className="h-48 w-full rounded-xl" />
            </Card>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main 2/3 column */}
          <div className="lg:col-span-2 space-y-6">
            {mainContent}
          </div>

          {/* Sidebar 1/3 column */}
          {sidebarContent && (
            <div className="space-y-6">
              {sidebarContent}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
