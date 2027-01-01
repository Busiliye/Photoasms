import type { Ctx, JobName } from './context';
import { expandCampaign, expireStaleMessages, requeueStuckMessages, handleDeliveryReport, sendMessages, startDueCampaigns } from './messaging';
import { deliverWebhook } from './webhooks';
import { reconcilePayments } from './payments';
import { checkProviderBalances } from './alerts';
import { generateAllInvoices } from './documents';
import { processImport, type ImportMapping } from './contacts';
import { applyRetention } from './support';
import { runDueAutomations } from './automations';

/** One dispatcher for every background job, used by the BullMQ worker and by tests. */
export async function runJob(ctx: Ctx, name: JobName, data: Record<string, unknown>) {
  switch (name) {
    case 'campaign.expand':
      return expandCampaign(ctx, data.campaignId as string);
    case 'message.send':
      return sendMessages(ctx, data.messageIds as string[]);
    case 'dlr.process':
      return handleDeliveryReport(ctx, data.raw as never);
    case 'webhook.deliver':
      return deliverWebhook(ctx, data.deliveryId as string);
    case 'payments.reconcile':
      return reconcilePayments(ctx);
    case 'messages.expire':
      return { ...(await expireStaleMessages(ctx)), ...(await requeueStuckMessages(ctx)) };
    case 'campaigns.scheduled':
      return startDueCampaigns(ctx);
    case 'automations.run':
      return runDueAutomations(ctx);
    case 'alerts.check':
      return checkProviderBalances(ctx);
    case 'reports.monthlyInvoices':
      return generateAllInvoices(ctx);
    case 'contacts.import':
      return processImport(ctx, data as { importId: string; key: string; filename: string; mapping: ImportMapping; groupId: string | null; consent: { source: string; purpose: string } });
    case 'retention.apply':
      return applyRetention(ctx);
    default:
      throw new Error(`Unknown job ${String(name)}`);
  }
}
