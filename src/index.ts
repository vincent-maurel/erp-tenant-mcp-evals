import { McpServer } from "@modelcontextprotocol/server";
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import {
  ErpLedger,
  TenantAccessError,
  seedDemoLedger,
  type Customer,
  type Invoice,
} from "./domain.js";

const tenantField = z.string().trim().min(1).describe("Tenant the caller is acting for.");

const listCustomersInput = z.object({ tenantId: tenantField });
const getCustomerInput = z.object({
  tenantId: tenantField,
  customerId: z.string().min(1),
});
const listInvoicesInput = z.object({ tenantId: tenantField });
const createInvoiceInput = z.object({
  tenantId: tenantField,
  customerId: z.string().min(1),
  amountCents: z.number().int().positive(),
  currency: z.string().trim().min(3).max(3).optional(),
});

const customerOutput = z.object({
  id: z.string(),
  tenantId: z.string(),
  name: z.string(),
});
const invoiceOutput = z.object({
  id: z.string(),
  tenantId: z.string(),
  customerId: z.string(),
  amountCents: z.number(),
  currency: z.string(),
  status: z.enum(["draft", "open", "paid"]),
});

export function createErpMcpServer(ledger: ErpLedger = seedDemoLedger().ledger): McpServer {
  const server = new McpServer({
    name: "erp-tenant",
    version: "1.0.0",
  });

  server.registerTool(
    "list_customers",
    {
      title: "List customers",
      description: "List customers that belong to the given tenant.",
      inputSchema: listCustomersInput,
      outputSchema: z.object({ customers: z.array(customerOutput) }),
    },
    async ({ tenantId }) => {
      return runTool(() => {
        const customers = ledger.listCustomers(tenantId);
        return ok({ customers }, customers);
      });
    },
  );

  server.registerTool(
    "get_customer",
    {
      title: "Get customer",
      description: "Fetch one customer when it belongs to the given tenant.",
      inputSchema: getCustomerInput,
      outputSchema: customerOutput,
    },
    async ({ tenantId, customerId }) => {
      return runTool(() => {
        const customer = ledger.getCustomer(tenantId, customerId);
        return ok(customer, customer);
      });
    },
  );

  server.registerTool(
    "list_invoices",
    {
      title: "List invoices",
      description: "List invoices that belong to the given tenant.",
      inputSchema: listInvoicesInput,
      outputSchema: z.object({ invoices: z.array(invoiceOutput) }),
    },
    async ({ tenantId }) => {
      return runTool(() => {
        const invoices = ledger.listInvoices(tenantId);
        return ok({ invoices }, invoices);
      });
    },
  );

  server.registerTool(
    "create_invoice",
    {
      title: "Create invoice",
      description: "Create a draft invoice for a customer in the same tenant.",
      inputSchema: createInvoiceInput,
      outputSchema: invoiceOutput,
    },
    async ({ tenantId, customerId, amountCents, currency }) => {
      return runTool(() => {
        const invoice = ledger.createInvoice(tenantId, {
          customerId,
          amountCents,
          ...(currency === undefined ? {} : { currency }),
        });
        return ok(invoice, invoice);
      });
    },
  );

  return server;
}

function ok(structuredContent: Customer | Invoice | { customers: Customer[] } | { invoices: Invoice[] }, value: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(value) }],
    structuredContent,
  };
}

function runTool<T>(action: () => T): T | { isError: true; content: [{ type: "text"; text: string }] } {
  try {
    return action();
  } catch (error) {
    const message = error instanceof TenantAccessError ? error.message : "The tool failed.";
    return {
      isError: true,
      content: [{ type: "text", text: message }],
    };
  }
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) {
  const server = createErpMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

export { ErpLedger, TenantAccessError, seedDemoLedger };
