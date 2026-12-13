import React, { useState } from 'react';
import { useAuth } from './context/AuthContext';
import FintechSidebar from './components/FintechSidebar';
import FintechBottomNav from './components/FintechBottomNav';
import FintechDrawer from './components/FintechDrawer';
import DashboardScreen from './screens/DashboardScreen';
import TransactionHistoryScreen from './screens/TransactionHistoryScreen';
import UnifiedLogHubScreen from './screens/UnifiedLogHubScreen';
import FbHubScreen from './screens/FbHubScreen';
import SettingsScreen from './screens/SettingsScreen';
import LoginScreen from './screens/LoginScreen';

// Sub-Screens
import LogReportScreen from './screens/LogReportScreen';
import OverShortageScreen from './screens/OverShortageScreen';
import ExpenseHistoryScreen from './screens/ExpenseHistoryScreen';
import CashierLogsScreen from './screens/CashierLogsScreen';
import ReceivingHistoryScreen from './screens/ReceivingHistoryScreen';
import PurchaseReportsScreen from './screens/PurchaseReportsScreen';
import SalesVsBankDetailsScreen from './screens/SalesVsBankDetailsScreen';

// Modals
import PosIngestionModal from './screens/PosIngestionModal';
import RecordCashIncomeModal from './screens/RecordCashIncomeModal';
import ExpenseEntryModal from './screens/ExpenseEntryModal';
import CashierEntryModal from './screens/CashierEntryModal';
import PurchaseEntryModal from './screens/PurchaseEntryModal';
import GoodsReceivingModal from './screens/GoodsReceivingModal';
import FilterBanksModal from './screens/FilterBanksModal';
import ClearDataModal from './screens/ClearDataModal';
import ChangePasswordModal from './screens/ChangePasswordModal';
import SmsForwardingModal from './screens/SmsForwardingModal';
import ReprocessModal from './screens/ReprocessModal';
import BankMessagesModal from './screens/BankMessagesModal';
import ManageBanksModal from './screens/ManageBanksModal';
import PosDevicesModal from './screens/PosDevicesModal';
import RbacManagementModal from './screens/RbacManagementModal';
import ApprovalsModal from './screens/ApprovalsModal';
import VerificationModal from './screens/VerificationModal';
import { AuthProvider } from './context/AuthContext';
import { AppPermissions } from './services/rbacService';
import { subscribeToPosApiConfigs } from './services/firebaseClient';
import { POS_API_SYNC_INTERVAL_MS, runScheduledPosApiSyncAll } from './services/posApiSyncService';

function AppContent() {
  const { user, hasPermission, hasAnyPermission, isAdmin } = useAuth();

  // Navigation State
  const [activeTab, setActiveTab] = useState('home');
  const [activeSubScreen, setActiveSubScreen] = useState(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  // Global 50-minute POS API auto-sync scheduler (keeps running across all tabs)
  const apiConfigsRef = React.useRef([]);
  React.useEffect(() => {
    if (!user) return;
    let initialRunDone = false;
    const unsub = subscribeToPosApiConfigs((configs) => {
      apiConfigsRef.current = configs || [];
      if (!initialRunDone && configs && configs.length > 0) {
        initialRunDone = true;
        runScheduledPosApiSyncAll(configs).catch(() => {});
      }
    });

    const intervalId = setInterval(() => {
      if (apiConfigsRef.current.length > 0) {
        runScheduledPosApiSyncAll(apiConfigsRef.current, { force: true }).catch(() => {});
      }
    }, POS_API_SYNC_INTERVAL_MS);

    return () => {
      unsub();
      clearInterval(intervalId);
    };
  }, [user?.uid]);

  // If activeTab is settings but user lacks settings permission, fallback to home
  React.useEffect(() => {
    if (activeTab === 'settings' && !isAdmin && !hasPermission(AppPermissions.settingsView)) {
      setActiveTab('home');
      setActiveSubScreen(null);
    }
  }, [activeTab, isAdmin, hasPermission(AppPermissions.settingsView)]);

  // Modals State
  const [modalOpen, setModalOpen] = useState(null); // 'pos_ingestion', 'record_cash', etc.

  if (!user) {
    return <LoginScreen />;
  }

  // Handle Tab Switch (clears sub-screens & validates permissions)
  const handleTabChange = (tabId) => {
    if (tabId === 'settings' && !isAdmin && !hasPermission(AppPermissions.settingsView)) {
      return;
    }
    setActiveTab(tabId);
    setActiveSubScreen(null);
  };

  // Render Sub-Screen if active
  const renderSubScreen = () => {
    switch (activeSubScreen) {
      case 'sales_audit':
        return <LogReportScreen onBack={() => setActiveSubScreen(null)} />;
      case 'over_shortage':
        return <OverShortageScreen onBack={() => setActiveSubScreen(null)} />;
      case 'expense_history':
        return (
          <ExpenseHistoryScreen 
            onBack={() => setActiveSubScreen(null)} 
            onOpenAddExpense={() => setModalOpen('expense_entry')} 
          />
        );
      case 'cashier_logs':
        return (
          <CashierLogsScreen 
            onBack={() => setActiveSubScreen(null)} 
            onOpenAddCashierSale={() => setModalOpen('cashier_entry')} 
          />
        );
      case 'receiving_history':
        return (
          <ReceivingHistoryScreen 
            onBack={() => setActiveSubScreen(null)} 
            onOpenGoodsReceiving={() => setModalOpen('goods_receiving')} 
          />
        );
      case 'purchase_reports':
        return (
          <PurchaseReportsScreen 
            onBack={() => setActiveSubScreen(null)} 
            onOpenPurchaseEntry={() => setModalOpen('purchase_entry')} 
          />
        );
      case 'daily_breakdown':
        return <SalesVsBankDetailsScreen onBack={() => setActiveSubScreen(null)} />;
      default:
        return null;
    }
  };

  // Render Tab Screen
  const renderTabScreen = () => {
    switch (activeTab) {
      case 'home':
        return (
          <DashboardScreen
            onMenuClick={() => setIsDrawerOpen(true)}
            onOpenPosIngestion={() => setModalOpen('pos_ingestion')}
            onOpenOverShortage={() => setActiveSubScreen('over_shortage')}
            onOpenDailyBreakdown={() => setActiveSubScreen('daily_breakdown')}
            onOpenFilterBanks={() => setModalOpen('filter_banks')}
            onOpenRecordCash={() => setModalOpen('record_cash')}
            onOpenVerification={() => setModalOpen('verification')}
          />
        );
      case 'transactions':
        return (
          <TransactionHistoryScreen
            onMenuClick={() => setIsDrawerOpen(true)}
            onOpenRecordCash={() => setModalOpen('record_cash')}
            onOpenVerification={() => setModalOpen('verification')}
          />
        );
      case 'audit':
        return (
          <UnifiedLogHubScreen
            onMenuClick={() => setIsDrawerOpen(true)}
            onOpenSalesAudit={() => setActiveSubScreen('sales_audit')}
            onOpenExpenseHistory={() => setActiveSubScreen('expense_history')}
            onOpenCashierLogs={() => setActiveSubScreen('cashier_logs')}
            onOpenOverShortage={() => setActiveSubScreen('over_shortage')}
            onOpenReceivingHistory={() => setActiveSubScreen('receiving_history')}
            onOpenPurchaseReports={() => setActiveSubScreen('purchase_reports')}
            onOpenPermissionDebugger={() => setModalOpen('rbac')}
          />
        );
      case 'fb':
        return (
          <FbHubScreen
            onMenuClick={() => setIsDrawerOpen(true)}
            onOpenExpenseEntry={() => setModalOpen('expense_entry')}
            onOpenDailyExpenseReport={() => setActiveSubScreen('expense_history')}
            onOpenPurchaseEntry={() => setModalOpen('purchase_entry')}
            onOpenPurchaseReports={() => setActiveSubScreen('purchase_reports')}
            onOpenGoodsReceiving={() => setModalOpen('goods_receiving')}
            onOpenDailyReceivingReport={() => setActiveSubScreen('receiving_history')}
            onOpenManualSalesEntry={() => setModalOpen('cashier_entry')}
            onOpenDailyCashierReport={() => setActiveSubScreen('cashier_logs')}
          />
        );
      case 'settings':
        return (
          <SettingsScreen
            onMenuClick={() => setIsDrawerOpen(true)}
            onOpenPosDevices={() => setModalOpen('pos_devices')}
            onOpenRawMessages={() => setModalOpen('bank_messages')}
            onOpenRbac={() => setModalOpen('rbac')}
            onOpenApprovals={() => setModalOpen('approvals')}
            onOpenManageBanks={() => setModalOpen('manage_banks')}
            onOpenReprocess={() => setModalOpen('reprocess')}
            onOpenClearData={() => setModalOpen('clear_data')}
          />
        );
      default:
        return null;
    }
  };

  return (
    <div className="min-h-screen bg-[#070A10] flex font-sans antialiased text-white selection:bg-[#00D1FF]/30 selection:text-white">
      {/* Persistent Desktop Sidebar (Hidden on mobile) */}
      <FintechSidebar
        activeTab={activeTab}
        onChangeTab={handleTabChange}
        onOpenPosIngestion={() => setModalOpen('pos_ingestion')}
        onOpenRecordCash={() => setModalOpen('record_cash')}
        onOpenVerification={() => setModalOpen('verification')}
        onOpenExpenseEntry={() => setModalOpen('expense_entry')}
        onOpenSmsForwarding={() => setModalOpen('sms_forwarding')}
      />

      {/* Main Web Content Canvas */}
      <div className="flex-1 flex flex-col min-w-0 bg-[#0D121D] min-h-screen">
        <main className="flex-1 flex flex-col">
          {activeSubScreen ? renderSubScreen() : renderTabScreen()}
        </main>

        {/* Mobile Bottom Navigation (Shown only on small screens) */}
        {!activeSubScreen && (
          <FintechBottomNav
            activeTab={activeTab}
            onChangeTab={handleTabChange}
          />
        )}
      </div>

      {/* Global Slide-out Drawer (for mobile / tablet screens) */}
      <FintechDrawer
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        onNavigate={handleTabChange}
        onOpenSmsForwarding={() => setModalOpen('sms_forwarding')}
        onOpenChangePassword={() => setModalOpen('change_password')}
        onOpenReprocess={() => setModalOpen('reprocess')}
        onOpenRawMessages={() => setModalOpen('bank_messages')}
      />

      {/* Modals & Dialogs */}
      <PosIngestionModal
        isOpen={modalOpen === 'pos_ingestion'}
        onClose={() => setModalOpen(null)}
      />
      <RecordCashIncomeModal
        isOpen={modalOpen === 'record_cash'}
        onClose={() => setModalOpen(null)}
      />
      <ExpenseEntryModal
        isOpen={modalOpen === 'expense_entry'}
        onClose={() => setModalOpen(null)}
      />
      <CashierEntryModal
        isOpen={modalOpen === 'cashier_entry'}
        onClose={() => setModalOpen(null)}
      />
      <PurchaseEntryModal
        isOpen={modalOpen === 'purchase_entry'}
        onClose={() => setModalOpen(null)}
      />
      <GoodsReceivingModal
        isOpen={modalOpen === 'goods_receiving'}
        onClose={() => setModalOpen(null)}
      />
      <FilterBanksModal
        isOpen={modalOpen === 'filter_banks'}
        onClose={() => setModalOpen(null)}
      />
      <ClearDataModal
        isOpen={modalOpen === 'clear_data'}
        onClose={() => setModalOpen(null)}
      />
      <ChangePasswordModal
        isOpen={modalOpen === 'change_password'}
        onClose={() => setModalOpen(null)}
      />
      <SmsForwardingModal
        isOpen={modalOpen === 'sms_forwarding'}
        onClose={() => setModalOpen(null)}
      />
      <ReprocessModal
        isOpen={modalOpen === 'reprocess'}
        onClose={() => setModalOpen(null)}
      />
      <BankMessagesModal
        isOpen={modalOpen === 'bank_messages'}
        onClose={() => setModalOpen(null)}
      />
      <ManageBanksModal
        isOpen={modalOpen === 'manage_banks'}
        onClose={() => setModalOpen(null)}
      />
      <PosDevicesModal
        isOpen={modalOpen === 'pos_devices'}
        onClose={() => setModalOpen(null)}
      />
      <RbacManagementModal
        isOpen={modalOpen === 'rbac'}
        onClose={() => setModalOpen(null)}
      />
      <ApprovalsModal
        isOpen={modalOpen === 'approvals'}
        onClose={() => setModalOpen(null)}
      />
      <VerificationModal
        isOpen={modalOpen === 'verification'}
        onClose={() => setModalOpen(null)}
      />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}
