import nodemailer from 'npm:nodemailer@10.6.7';
import { serviceClient } from '../_shared/access.ts';
import { validWebhookToken } from '../_shared/asaas.ts';
import { handleContractNotificationRequest, processContractNotification, sendSmtpMessage, smtpOptions } from '../_shared/contract-notification-worker.ts';

Deno.serve((req) => handleContractNotificationRequest(req, (key) => Deno.env.get(key), {
  authorized: validWebhookToken,
  process: async (settings) => {
    const service = serviceClient();
    const rpc = async (name: string, args = {}) => {
      const { data, error } = await service.rpc(name, args);
      if (error || data == null) throw new Error('Database operation failed');
      return data;
    };
    return processContractNotification(settings, {
      claim: () => rpc('contract_notification_claim'),
      begin: (id, lease) => rpc('contract_notification_begin', {p_id:id,p_lease:lease}),
      finish: (id, lease, accepted) => rpc('contract_notification_finish', {p_id:id,p_lease:lease,p_accepted:accepted}),
      send: async (message) => {
        const transporter = nodemailer.createTransport(smtpOptions(settings));
        return sendSmtpMessage(message, transporter);
      },
    });
  },
}));
