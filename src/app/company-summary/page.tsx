import { getDashboardStats } from '@/app/actions';
import CompanySummaryClient from '@/components/CompanySummaryClient';

export const dynamic = 'force-dynamic';

export default async function CompanySummaryPage() {
  const result = await getDashboardStats();
  const data =
    result.success && result.data
      ? result.data
      : {
          totalRevenue: 0,
          customers: 0,
          recentInvoices: [],
          recentQuotations: [],
          recentDeliveryChallans: [],
          recentCashBills: [],
        };

  return (
    <CompanySummaryClient
      invoices={data.recentInvoices || []}
      quotations={data.recentQuotations || []}
      cashBills={data.recentCashBills || []}
      deliveryChallans={data.recentDeliveryChallans || []}
    />
  );
}
