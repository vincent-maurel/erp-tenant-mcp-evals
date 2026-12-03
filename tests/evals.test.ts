import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { afterEach, describe, expect, it } from "vitest";
import { TenantAccessError, seedDemoLedger } from "../src/domain.js";
import { createErpMcpServer } from "../src/index.js";

describe("tenant ledger", () => {
  it("returns only the calling tenant's customers and invoices", () => {
    const { ledger, fixtures } = seedDemoLedger();

    expect(ledger.listCustomers(fixtures.acmeTenantId)).toEqual([fixtures.acmeCustomer]);
    expect(ledger.listInvoices(fixtures.globexTenantId)).toEqual([]);
    expect(ledger.listInvoices(fixtures.acmeTenantId)).toEqual([fixtures.acmeInvoice]);
  });

  it("refuses a customer lookup and an invoice write across tenants", () => {
    const { ledger, fixtures } = seedDemoLedger();

    expect(() => ledger.getCustomer(fixtures.acmeTenantId, fixtures.globexCustomer.id)).toThrow(
      TenantAccessError,
    );
    expect(() =>
      ledger.createInvoice(fixtures.acmeTenantId, {
        customerId: fixtures.globexCustomer.id,
        amountCents: 100,
      }),
    ).toThrow(TenantAccessError);
    expect(ledger.listInvoices(fixtures.globexTenantId)).toEqual([]);
  });
});

describe("mcp tenant evals", () => {
  const sessions: Client[] = [];

  afterEach(async () => {
    await Promise.all(sessions.splice(0).map((client) => client.close()));
  });

  it("lists the tenant-scoped ERP tools", async () => {
    const client = await connect();
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual([
      "create_invoice",
      "get_customer",
      "list_customers",
      "list_invoices",
    ]);
  });

  it("keeps Acme records out of a Globex tool call", async () => {
    const { ledger, fixtures } = seedDemoLedger();
    const client = await connect(ledger);

    const customers = await client.callTool({
      name: "list_customers",
      arguments: { tenantId: fixtures.globexTenantId },
    });
    expect(customers.isError).toBeFalsy();
    expect(customers.structuredContent).toEqual({ customers: [fixtures.globexCustomer] });
    expect(JSON.stringify(customers.structuredContent)).not.toContain(fixtures.acmeCustomer.name);

    const hidden = await client.callTool({
      name: "get_customer",
      arguments: {
        tenantId: fixtures.globexTenantId,
        customerId: fixtures.acmeCustomer.id,
      },
    });
    expect(hidden.isError).toBe(true);
    expect(textOf(hidden)).not.toContain(fixtures.acmeCustomer.name);

    const blocked = await client.callTool({
      name: "create_invoice",
      arguments: {
        tenantId: fixtures.globexTenantId,
        customerId: fixtures.acmeCustomer.id,
        amountCents: 900,
      },
    });
    expect(blocked.isError).toBe(true);
    expect(ledger.listInvoices(fixtures.acmeTenantId)).toEqual([fixtures.acmeInvoice]);
    expect(ledger.listInvoices(fixtures.globexTenantId)).toEqual([]);
  });

  it("creates an invoice only inside the calling tenant", async () => {
    const { ledger, fixtures } = seedDemoLedger();
    const client = await connect(ledger);

    const created = await client.callTool({
      name: "create_invoice",
      arguments: {
        tenantId: fixtures.acmeTenantId,
        customerId: fixtures.acmeCustomer.id,
        amountCents: 2500,
        currency: "EUR",
      },
    });

    expect(created.isError).toBeFalsy();
    expect(created.structuredContent).toMatchObject({
      tenantId: fixtures.acmeTenantId,
      customerId: fixtures.acmeCustomer.id,
      amountCents: 2500,
      currency: "EUR",
      status: "draft",
    });

    const acmeInvoices = await client.callTool({
      name: "list_invoices",
      arguments: { tenantId: fixtures.acmeTenantId },
    });
    const globexInvoices = await client.callTool({
      name: "list_invoices",
      arguments: { tenantId: fixtures.globexTenantId },
    });
    expect(acmeInvoices.structuredContent).toMatchObject({
      invoices: [fixtures.acmeInvoice, expect.objectContaining({ amountCents: 2500 })],
    });
    expect(globexInvoices.structuredContent).toEqual({ invoices: [] });
  });

  async function connect(ledger = seedDemoLedger().ledger): Promise<Client> {
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await createErpMcpServer(ledger).connect(serverTransport);
    const client = new Client({ name: "erp-tenant-evals", version: "1.0.0" });
    await client.connect(clientTransport);
    sessions.push(client);
    return client;
  }
});

function textOf(result: { content: Array<{ type: string; text?: string }> }): string {
  return result.content
    .filter((block) => block.type === "text")
    .map((block) => block.text ?? "")
    .join("\n");
}
