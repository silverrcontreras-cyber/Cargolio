import { BrowserRouter, Routes, Route, Navigate, Outlet } from 'react-router-dom';
import { AuthProvider, useAuth, portalPath } from './lib/auth';
import { RegionalSettingsProvider } from './lib/regionalSettings';
import TenantBlockedScreen from './components/TenantBlockedScreen';
import { PendingOrdersProvider } from './lib/pendingOrders';
// Layouts
import AdminLayout from './components/Layout';
import SuperAdminLayout from './portals/SuperAdmin/Layout';
import DriverLayout from './portals/Driver/Layout';
import ClientLayout from './portals/Client/Layout';
import VendorLayout from './portals/Vendor/Layout';

// Public pages
import Login from './pages/Login';
import Register from './pages/Register';
import DriverApplication from './pages/DriverApplication';
import ForcePasswordChange from './pages/ForcePasswordChange';
import ResetPassword from './pages/ResetPassword';
import VerifyEmail from './pages/VerifyEmail';
import EmailVerified from './pages/EmailVerified';
import VerificationExpired from './pages/VerificationExpired';
import ChoosePlan from './pages/ChoosePlan';
import MFASetup from './pages/MFASetup';
import MFAChallenge from './pages/MFAChallenge';

// Super Admin portal
import SuperAdminDashboard from './portals/SuperAdmin/Dashboard';
import SuperAdminTenants from './portals/SuperAdmin/Tenants';
import SuperAdminUserSearch from './portals/SuperAdmin/UserSearch';
import SuperAdminPlans from './portals/SuperAdmin/Plans';
import SuperAdminSubscriptions from './portals/SuperAdmin/Subscriptions';
import SuperAdminAnalytics from './portals/SuperAdmin/Analytics';
import SuperAdminReports from './portals/SuperAdmin/Reports';
import SuperAdminMessaging from './portals/SuperAdmin/Messaging';
import SuperAdminAuditLogs from './portals/SuperAdmin/AuditLogs';
import SuperAdminBilling from './portals/SuperAdmin/Billing';
import SuperAdminSupportCenter from './portals/SuperAdmin/SupportCenter';
import SuperAdminPlatformHealth from './portals/SuperAdmin/PlatformHealth';
import SuperAdminTrialSettings from './portals/SuperAdmin/TrialSettings';
import SuperAdminTaxPackages from './portals/SuperAdmin/TaxPackageAdmin';
import TenantWorkspaceLayout from './portals/SuperAdmin/TenantWorkspaceLayout';
import TenantDashboard from './portals/SuperAdmin/TenantDashboard';
import TenantUsers from './portals/SuperAdmin/TenantUsers';
import TenantShipments from './portals/SuperAdmin/TenantShipments';
import TenantBilling from './portals/SuperAdmin/TenantBilling';
import TenantReports from './portals/SuperAdmin/TenantReports';
import TenantActivityLogs from './portals/SuperAdmin/TenantActivityLogs';
import TenantSettings from './portals/SuperAdmin/TenantSettings';
import SuperAdminPlatformSettings from './portals/SuperAdmin/PlatformSettings';

// Driver portal
import DriverDashboard from './portals/Driver/Dashboard';

// Client portal
import ClientDashboard from './portals/Client/Dashboard';
import VendorDashboard from './portals/Vendor/Dashboard';
import VendorCreateDelivery from './portals/Vendor/CreateDelivery';
import VendorShipments from './portals/Vendor/Shipments';
import VendorLabels from './portals/Vendor/Labels';
import VendorInvoices from './portals/Vendor/Invoices';
import VendorReports from './portals/Vendor/Reports';
import VendorLiveChat from './portals/Vendor/LiveChat';
import VendorNotifications from './portals/Vendor/Notifications';
import VendorSettings from './portals/Vendor/Settings';
import VendorRecipients from './portals/Vendor/Recipients';
import VendorLocations from './portals/Vendor/Locations';
import VendorAccount from './portals/Vendor/Account';
import VendorLiveTracking from './portals/Vendor/LiveTracking';
import VendorManifests from './portals/Vendor/Manifests';
import VendorDrivers from './portals/Vendor/Drivers';

// Admin portal pages (existing)
import Dashboard from './pages/Dashboard';
import PlansPage from './pages/Plans';
import OnboardingPlan from './pages/OnboardingPlan';
import OnboardingSetup from './pages/OnboardingSetup';
import LiveDispatch from './pages/LiveDispatch';
import RouteDispatch from './pages/RouteDispatch';
import Deliveries from './pages/Deliveries';
import Drivers from './pages/Drivers';
import Vendors from './pages/Vendors';
import Customers from './pages/Customers';
import GPSLiveMap from './pages/GPSLiveMap';
import BarcodeScanner from './pages/BarcodeScanner';
import CSVUpload from './pages/CSVUpload';
import Invoices from './pages/Invoices';
import Payments from './pages/Payments';
import Pricing from './pages/Pricing';
import DriverCompensation from './pages/DriverCompensation';
import Reimbursements from './pages/Reimbursements';
import Analytics from './pages/Analytics';
import Reports from './pages/Reports';
import Notifications from './pages/Notifications';
import Support from './pages/Support';
import Settings from './pages/Settings';
import UserRoles from './pages/UserRoles';
import TeamMembers from './pages/TeamMembers';
import RolesPermissions from './pages/RolesPermissions';
import SubscriptionBilling from './pages/SubscriptionBilling';
import Integrations from './pages/Integrations';
import LiveChat from './pages/LiveChat';
import Calendar from './pages/Calendar';
import DriverProfile from './pages/DriverProfile';
import DemoSandbox from './pages/DemoSandbox';
import AIAgents from './pages/AIAgents';
import AIAssistant from './pages/AIAssistant';
import TaxCenter from './pages/TaxCenter';
import AddressBook from './pages/AddressBook';
import DeliveryDetails from './pages/DeliveryDetails';
import Hubs from './pages/Hubs';
import Transfers from './pages/Transfers';
import AutomationRules from './pages/AutomationRules';
import InvoiceBuilder from './pages/InvoiceBuilder';
import SecurityCenter from './pages/SecurityCenter';

const Spinner = () => (
  <div className="min-h-screen bg-dark-950 flex items-center justify-center">
    <div className="w-6 h-6 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
  </div>
);

// Guard that requires auth + specific roles. Redirects non-matching roles to their portal.
function RoleRoute({ allowed }: { allowed: string[] }) {
  const { user, profile, loading, tenantBlocked, passwordForceReset, emailUnverified, mfaEnabled, mfaVerified } = useAuth();
  if (loading) return <Spinner />;
  if (!user) return <Navigate to="/login" replace />;
  // Email verification gate — all roles must verify before accessing any portal
  if (emailUnverified) return <Navigate to="/verify-email" replace />;
  if (passwordForceReset) return <Navigate to="/force-password-change" replace />;
  // MFA gate — if enrolled but not yet verified this session, redirect to challenge
  if (mfaEnabled && !mfaVerified) return <Navigate to="/mfa-challenge" replace state={{ factorId: '', userId: user.id, tenantId: profile?.tenant_id ?? null, role: profile?.role }} />;
  // If profile loaded and role isn't in allowed list, redirect to correct portal
  if (profile && !allowed.includes(profile.role)) {
    return <Navigate to={portalPath(profile.role)} replace />;
  }
  // Block access for non-super_admin users when tenant lifecycle_status is suspended/archived/deleted
  if (tenantBlocked && profile?.role !== 'super_admin') {
    return <TenantBlockedScreen />;
  }
  return <Outlet />;
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <RegionalSettingsProvider>
        <PendingOrdersProvider>
        <Routes>
          {/* ── Public ── */}
          <Route path="/login"        element={<Login />} />
          <Route path="/register"     element={<Register />} />
          <Route path="/driver-apply" element={<DriverApplication />} />
          <Route path="/force-password-change" element={<ForcePasswordChange />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/verify-email" element={<VerifyEmail />} />
          <Route path="/email-verified" element={<EmailVerified />} />
          <Route path="/verification-expired" element={<VerificationExpired />} />
          <Route path="/choose-plan" element={<ChoosePlan />} />
          <Route path="/mfa-setup" element={<MFASetup />} />
          <Route path="/mfa-challenge" element={<MFAChallenge />} />

          {/* ── Super Admin portal ── */}
          <Route element={<RoleRoute allowed={['super_admin']} />}>
            <Route element={<SuperAdminLayout />}>
              <Route path="/super-admin"                   element={<SuperAdminDashboard />} />
              <Route path="/super-admin/tenants"           element={<SuperAdminTenants />} />
              <Route path="/super-admin/user-search"       element={<SuperAdminUserSearch />} />
              <Route path="/super-admin/users"             element={<Navigate to="/super-admin/user-search" replace />} />
              <Route path="/super-admin/plans"             element={<SuperAdminPlans />} />
              <Route path="/super-admin/subscriptions"     element={<SuperAdminSubscriptions />} />
              <Route path="/super-admin/analytics"         element={<SuperAdminAnalytics />} />
              <Route path="/super-admin/reports"           element={<SuperAdminReports />} />
              <Route path="/super-admin/messaging"         element={<SuperAdminMessaging />} />
              <Route path="/super-admin/audit-logs"        element={<SuperAdminAuditLogs />} />
              <Route path="/super-admin/billing"           element={<SuperAdminBilling />} />
              <Route path="/super-admin/support"           element={<SuperAdminSupportCenter />} />
              <Route path="/super-admin/platform-health"   element={<SuperAdminPlatformHealth />} />
              <Route path="/super-admin/trial-settings"    element={<SuperAdminTrialSettings />} />
              <Route path="/super-admin/tax-packages"      element={<SuperAdminTaxPackages />} />
              <Route path="/super-admin/settings"          element={<SuperAdminPlatformSettings />} />

              {/* Tenant workspace — nested routes */}
              <Route path="/super-admin/tenants/:tenantId" element={<TenantWorkspaceLayout />}>
                <Route path="dashboard"      element={<TenantDashboard />} />
                <Route path="dispatchers"    element={<TenantUsers />} />
                <Route path="drivers"        element={<TenantUsers />} />
                <Route path="vendors"        element={<TenantUsers />} />
                <Route path="customers"      element={<TenantUsers />} />
                <Route path="team-members"   element={<TenantUsers />} />
                <Route path="shipments"      element={<TenantShipments />} />
                <Route path="billing"        element={<TenantBilling />} />
                <Route path="reports"        element={<TenantReports />} />
                <Route path="activity-logs"  element={<TenantActivityLogs />} />
                <Route path="settings"       element={<TenantSettings />} />
                <Route index element={<Navigate to="dashboard" replace />} />
              </Route>
            </Route>
          </Route>

          {/* ── Admin / Dispatcher / Team Member portal ── */}
          <Route element={<RoleRoute allowed={['admin', 'dispatcher', 'super_admin', 'team_member']} />}>
            {/* Onboarding — no sidebar */}
            <Route path="/onboarding/plan"  element={<OnboardingPlan />} />
            <Route path="/onboarding/setup" element={<OnboardingSetup />} />

            <Route element={<AdminLayout />}>
              <Route path="/"              element={<Dashboard />} />
              <Route path="/dispatch"      element={<LiveDispatch />} />
              <Route path="/routes"        element={<RouteDispatch />} />
              <Route path="/deliveries"    element={<Deliveries />} />
              <Route path="/deliveries/:id" element={<DeliveryDetails />} />
              <Route path="/drivers"       element={<Drivers />} />
              <Route path="/drivers/:id"   element={<DriverProfile />} />
              <Route path="/vendors"       element={<Vendors />} />
              <Route path="/customers"     element={<Customers />} />
              <Route path="/gps"           element={<GPSLiveMap />} />
              <Route path="/barcode"       element={<BarcodeScanner />} />
              <Route path="/csv-upload"    element={<CSVUpload />} />
              <Route path="/invoices"      element={<Invoices />} />
              <Route path="/invoices/new"          element={<InvoiceBuilder />} />
              <Route path="/invoices/:id/edit"     element={<InvoiceBuilder />} />
              <Route path="/payments"      element={<Payments />} />
              <Route path="/pricing"       element={<Pricing />} />
              <Route path="/driver-pay"    element={<DriverCompensation />} />
              <Route path="/reimbursements" element={<Reimbursements />} />
              <Route path="/analytics"     element={<Analytics />} />
              <Route path="/reports"       element={<Reports />} />
              <Route path="/notifications" element={<Notifications />} />
              <Route path="/support"       element={<Support />} />
              <Route path="/settings"          element={<Settings />} />
              <Route path="/user-roles"         element={<UserRoles />} />
              <Route path="/team-members"       element={<TeamMembers />} />
              <Route path="/roles-permissions"  element={<RolesPermissions />} />
              <Route path="/subscription"       element={<SubscriptionBilling />} />
              <Route path="/integrations"       element={<Integrations />} />
              <Route path="/live-chat"     element={<LiveChat />} />
              <Route path="/calendar"      element={<Calendar />} />
              <Route path="/plans"         element={<PlansPage />} />
              <Route path="/demo"          element={<DemoSandbox />} />
              <Route path="/ai-agents"          element={<AIAgents />} />
              <Route path="/ai-assistant"       element={<AIAssistant />} />
              <Route path="/tax-center"         element={<TaxCenter />} />
              <Route path="/address-book"       element={<AddressBook />} />
              <Route path="/hubs"               element={<Hubs />} />
              <Route path="/transfers"          element={<Transfers />} />
              <Route path="/automation"         element={<AutomationRules />} />
              <Route path="/security-center"     element={<SecurityCenter />} />
            </Route>
          </Route>

          {/* ── Driver portal ── */}
          <Route element={<RoleRoute allowed={['driver']} />}>
            <Route element={<DriverLayout />}>
              <Route path="/driver"         element={<DriverDashboard />} />
              <Route path="/driver/profile" element={<DriverDashboard />} />
              <Route path="/driver/map"     element={<DriverDashboard />} />
            </Route>
          </Route>

          {/* ── Client portal ── */}
          <Route element={<RoleRoute allowed={['client']} />}>
            <Route element={<ClientLayout />}>
              <Route path="/client"          element={<ClientDashboard />} />
              <Route path="/client/orders"   element={<ClientDashboard />} />
              <Route path="/client/support"  element={<ClientDashboard />} />
              <Route path="/client/profile"  element={<ClientDashboard />} />
            </Route>
          </Route>

          {/* ── Vendor portal ── */}
          <Route element={<RoleRoute allowed={['vendor']} />}>
            <Route element={<VendorLayout />}>
              <Route path="/vendor"             element={<VendorDashboard />} />
              <Route path="/vendor/create"      element={<VendorCreateDelivery />} />
              <Route path="/vendor/shipments"   element={<VendorShipments />} />
              <Route path="/vendor/tracking"    element={<VendorLiveTracking />} />
              <Route path="/vendor/manifests"   element={<VendorManifests />} />
              <Route path="/vendor/drivers"     element={<VendorDrivers />} />
              <Route path="/vendor/recipients"  element={<VendorRecipients />} />
              <Route path="/vendor/locations"   element={<VendorLocations />} />
              <Route path="/vendor/labels"      element={<VendorLabels />} />
              <Route path="/vendor/invoices"    element={<VendorInvoices />} />
              <Route path="/vendor/reports"     element={<VendorReports />} />
              <Route path="/vendor/chat"        element={<VendorLiveChat />} />
              <Route path="/vendor/notifications" element={<VendorNotifications />} />
              <Route path="/vendor/account"     element={<VendorAccount />} />
              <Route path="/vendor/settings"    element={<VendorSettings />} />
            </Route>
          </Route>

          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
        </PendingOrdersProvider>
        </RegionalSettingsProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
