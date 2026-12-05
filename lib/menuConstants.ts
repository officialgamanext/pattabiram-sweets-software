export interface MenuAccessPermission {
  menuKey: string;
  menuName: string;
  view: boolean;
  edit: boolean;
}

export interface MenuItemDefinition {
  key: string;
  name: string;
  path: string;
}

export const APP_MENUS: MenuItemDefinition[] = [
  { key: 'dashboard', name: 'Dashboard', path: '/' },
  { key: 'pos', name: 'Billing & POS', path: '/pos' },
  { key: 'pos_prices', name: 'Billing & POS Prices', path: '/pos-prices' },
  { key: 'orders', name: 'Orders & Billing', path: '/orders' },
  { key: 'ganesh_laddu_analysis', name: 'Ganesh Laddu Analysis', path: '/ganesh-laddu-analysis' },
  { key: 'wholesaler_orders', name: 'Wholesaler Orders', path: '/wholesaler-orders' },
  { key: 'walk_in_sales', name: 'Walk-In Sales', path: '/walk-in-sales' },
  { key: 'customers', name: 'Customers', path: '/customers' },
  { key: 'wholesalers', name: 'Wholesalers', path: '/wholesalers' },
  { key: 'items', name: 'Item Master & Pricing', path: '/items' },
  { key: 'variations', name: 'Variations', path: '/variations' },
  { key: 'festival_boxes', name: 'Festival Boxes', path: '/festival-boxes' },
  { key: 'price_list', name: 'Price List', path: '/price-list' },
  { key: 'inventory', name: 'Inventory & Stock', path: '/inventory' },
  { key: 'manufacturing_portal', name: 'Manufacturing Portal', path: '/manufacturing-portal' },
  { key: 'manufacturing', name: 'Manufacturing Setup', path: '/manufacturing' },
  { key: 'packing_portal', name: 'Packing Portal', path: '/packing-portal' },
  { key: 'packing', name: 'Packing Setup', path: '/packing' },
  { key: 'store', name: 'Store', path: '/store' },
  { key: 'utilities', name: 'Utilities Setup', path: '/utilities' },
  { key: 'employees', name: 'Employees Management', path: '/employees' },
  { key: 'payroll', name: 'Payroll & Attendance', path: '/payroll' },
  { key: 'employee_portal', name: 'Employee Portal', path: '/employee-portal' },
  { key: 'credit', name: 'Credit & Due Balances', path: '/credit' },
  { key: 'slot_categories', name: 'Slot Categories', path: '/slot-categories' },
  { key: 'tuesday_override', name: 'Tuesday Overrides', path: '/tuesday-override' },
  { key: 'live_sales', name: 'Live Sales', path: '/live-sales' },
  { key: 'live_sales_analytics', name: 'Live Sales Analytics', path: '/live-sales-analytics' },
  { key: 'loose_sales', name: 'Loose Sales', path: '/loose-sales' },
  { key: 'loose_sales_analytics', name: 'Loose Sales Analytics', path: '/loose-sales-analytics' },
  { key: 'audit_logs', name: 'Audit Logs & Cash Handover', path: '/audit-logs' },
  { key: 'support', name: 'Support & Tickets', path: '/support' },
  { key: 'settings', name: 'Settings', path: '/settings' }
];

/**
 * Dynamically merges an employee's existing saved permissions with the central APP_MENUS list.
 * Any new menu added to APP_MENUS automatically gets included!
 */
export function getMergedEmployeePermissions(
  existingPermissions?: MenuAccessPermission[]
): Record<string, MenuAccessPermission> {
  const permMap: Record<string, MenuAccessPermission> = {};

  APP_MENUS.forEach((menu) => {
    const existing = existingPermissions?.find((p) => p.menuKey === menu.key);
    permMap[menu.key] = {
      menuKey: menu.key,
      menuName: menu.name,
      view: existing ? existing.view : menu.key === 'employee_portal',
      edit: existing ? existing.edit : false
    };
  });

  return permMap;
}
