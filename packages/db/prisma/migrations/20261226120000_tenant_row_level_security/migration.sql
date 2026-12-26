-- Row-level security as a backstop for tenant isolation (master prompt section 6).
-- Application code already filters every query by account. In addition, tenant-scoped work runs inside
-- withTenant() (packages/services/src/rls.ts), which switches to the role photoasms_tenant and sets
-- app.account_id for that transaction only. For that role these policies hide every other account's rows,
-- even if a query forgets its account filter. Background jobs and staff tools keep the owner role and are
-- not affected. Creating the role needs CREATEROLE (the Docker Compose superuser has it); on a managed
-- database create the role once by hand with the same statements.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'photoasms_tenant') THEN
    CREATE ROLE photoasms_tenant NOLOGIN NOBYPASSRLS;
  END IF;
END
$$;
GRANT photoasms_tenant TO CURRENT_USER;
GRANT USAGE ON SCHEMA public TO photoasms_tenant;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO photoasms_tenant;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO photoasms_tenant;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO photoasms_tenant;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO photoasms_tenant;

ALTER TABLE "Account" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Account" TO photoasms_tenant
  USING ("id" = current_setting('app.account_id', true)) WITH CHECK ("id" = current_setting('app.account_id', true));

ALTER TABLE "Membership" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Membership" TO photoasms_tenant USING ("accountId" = current_setting('app.account_id', true)) WITH CHECK ("accountId" = current_setting('app.account_id', true));

ALTER TABLE "Session" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Session" TO photoasms_tenant USING ("accountId" = current_setting('app.account_id', true)) WITH CHECK ("accountId" = current_setting('app.account_id', true));

ALTER TABLE "ApiKey" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "ApiKey" TO photoasms_tenant USING ("accountId" = current_setting('app.account_id', true)) WITH CHECK ("accountId" = current_setting('app.account_id', true));

ALTER TABLE "Wallet" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Wallet" TO photoasms_tenant USING ("accountId" = current_setting('app.account_id', true)) WITH CHECK ("accountId" = current_setting('app.account_id', true));

ALTER TABLE "Payment" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Payment" TO photoasms_tenant USING ("accountId" = current_setting('app.account_id', true)) WITH CHECK ("accountId" = current_setting('app.account_id', true));

ALTER TABLE "Invoice" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Invoice" TO photoasms_tenant USING ("accountId" = current_setting('app.account_id', true)) WITH CHECK ("accountId" = current_setting('app.account_id', true));

ALTER TABLE "CustomerRateOverride" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "CustomerRateOverride" TO photoasms_tenant USING ("accountId" = current_setting('app.account_id', true)) WITH CHECK ("accountId" = current_setting('app.account_id', true));

ALTER TABLE "SenderId" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "SenderId" TO photoasms_tenant USING ("accountId" = current_setting('app.account_id', true)) WITH CHECK ("accountId" = current_setting('app.account_id', true));

ALTER TABLE "Document" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Document" TO photoasms_tenant USING ("accountId" = current_setting('app.account_id', true)) WITH CHECK ("accountId" = current_setting('app.account_id', true));

ALTER TABLE "Contact" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Contact" TO photoasms_tenant USING ("accountId" = current_setting('app.account_id', true)) WITH CHECK ("accountId" = current_setting('app.account_id', true));

ALTER TABLE "CustomField" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "CustomField" TO photoasms_tenant USING ("accountId" = current_setting('app.account_id', true)) WITH CHECK ("accountId" = current_setting('app.account_id', true));

ALTER TABLE "ContactGroup" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "ContactGroup" TO photoasms_tenant USING ("accountId" = current_setting('app.account_id', true)) WITH CHECK ("accountId" = current_setting('app.account_id', true));

ALTER TABLE "ContactImport" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "ContactImport" TO photoasms_tenant USING ("accountId" = current_setting('app.account_id', true)) WITH CHECK ("accountId" = current_setting('app.account_id', true));

ALTER TABLE "Suppression" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Suppression" TO photoasms_tenant USING (("accountId" = current_setting('app.account_id', true) OR "accountId" IS NULL)) WITH CHECK ("accountId" = current_setting('app.account_id', true));

ALTER TABLE "OptOutLink" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "OptOutLink" TO photoasms_tenant USING ("accountId" = current_setting('app.account_id', true)) WITH CHECK ("accountId" = current_setting('app.account_id', true));

ALTER TABLE "Template" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Template" TO photoasms_tenant USING ("accountId" = current_setting('app.account_id', true)) WITH CHECK ("accountId" = current_setting('app.account_id', true));

ALTER TABLE "Campaign" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Campaign" TO photoasms_tenant USING ("accountId" = current_setting('app.account_id', true)) WITH CHECK ("accountId" = current_setting('app.account_id', true));

ALTER TABLE "Message" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Message" TO photoasms_tenant USING ("accountId" = current_setting('app.account_id', true)) WITH CHECK ("accountId" = current_setting('app.account_id', true));

ALTER TABLE "InboundMessage" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "InboundMessage" TO photoasms_tenant USING ("accountId" = current_setting('app.account_id', true)) WITH CHECK ("accountId" = current_setting('app.account_id', true));

ALTER TABLE "WebhookEndpoint" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "WebhookEndpoint" TO photoasms_tenant USING ("accountId" = current_setting('app.account_id', true)) WITH CHECK ("accountId" = current_setting('app.account_id', true));

ALTER TABLE "AuditLog" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "AuditLog" TO photoasms_tenant USING ("accountId" = current_setting('app.account_id', true)) WITH CHECK ("accountId" = current_setting('app.account_id', true));

ALTER TABLE "DataRequest" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "DataRequest" TO photoasms_tenant USING ("accountId" = current_setting('app.account_id', true)) WITH CHECK ("accountId" = current_setting('app.account_id', true));

ALTER TABLE "SupportTicket" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "SupportTicket" TO photoasms_tenant USING ("accountId" = current_setting('app.account_id', true)) WITH CHECK ("accountId" = current_setting('app.account_id', true));
