import type { EmailMessage, EmailProvider } from '../types';

/** Writes emails to the log and keeps the last 200 in memory (development and tests). */
export class LogEmailProvider implements EmailProvider {
  readonly code = 'log';
  static readonly outbox: EmailMessage[] = [];
  async sendRaw(msg: EmailMessage): Promise<void> {
    LogEmailProvider.outbox.push(msg);
    if (LogEmailProvider.outbox.length > 200) LogEmailProvider.outbox.shift();
    if (process.env.NODE_ENV !== 'test') console.info(`[email:log] to=${msg.to} subject=${msg.subject}`);
  }
}

export class SmtpEmailProvider implements EmailProvider {
  readonly code = 'smtp';
  private transporter: Promise<{ sendMail: (m: object) => Promise<unknown> }>;
  constructor(smtpUrl: string, private readonly from: string) {
    this.transporter = import('nodemailer').then((nm) => nm.default.createTransport(smtpUrl));
  }
  async sendRaw(msg: EmailMessage): Promise<void> {
    const t = await this.transporter;
    await t.sendMail({ from: this.from, to: msg.to, subject: msg.subject, html: msg.html, text: msg.text });
  }
}
