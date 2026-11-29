// src/blueprints/index.js
// MobieX Page Blueprints Registry
// Standardized templates for Admin, Client, and Shipper pages.

// Admin Blueprints
export { default as AdminDashboardBlueprint } from './admin/AdminDashboardBlueprint'
export { default as AdminDataListBlueprint } from './admin/AdminDataListBlueprint'
export { default as AdminDetailPageBlueprint } from './admin/AdminDetailPageBlueprint'
export { default as AdminFormBlueprint } from './admin/AdminFormBlueprint'
export { default as AdminSettingsBlueprint } from './admin/AdminSettingsBlueprint'
export { default as AdminAnalyticsBlueprint } from './admin/AdminAnalyticsBlueprint'

// Client Blueprints
export { default as ClientHomepageBlueprint } from './client/ClientHomepageBlueprint'
export { default as ClientProductListBlueprint } from './client/ClientProductListBlueprint'
export { default as ClientProductDetailBlueprint } from './client/ClientProductDetailBlueprint'
export { default as ClientCartBlueprint } from './client/ClientCartBlueprint'
export { default as ClientCheckoutBlueprint } from './client/ClientCheckoutBlueprint'
export { default as ClientAccountBlueprint } from './client/ClientAccountBlueprint'

// Shipper Layout & Blueprints
export { default as ShipperMobileLayout } from './shipper/ShipperMobileLayout'
export { default as ShipperDashboardBlueprint } from './shipper/ShipperDashboardBlueprint'
export { default as ShipperAssignedOrdersBlueprint } from './shipper/ShipperAssignedOrdersBlueprint'
export { default as ShipperDeliveryDetailBlueprint } from './shipper/ShipperDeliveryDetailBlueprint'
export { default as ShipperStatusUpdateBlueprint } from './shipper/ShipperStatusUpdateBlueprint'
