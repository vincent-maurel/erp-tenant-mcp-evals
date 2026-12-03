export type TenantId = string;

export interface Customer {
  id: string;
  tenantId: TenantId;
  name: string;
}

export interface Invoice {
  id: string;
  tenantId: TenantId;
  customerId: string;
  amountCents: number;
  currency: string;
  status: "draft" | "open" | "paid";
}

export interface CreateInvoiceInput {
  customerId: string;
  amountCents: number;
  currency?: string;
}

/**
 * Thrown when a caller asks for a record that is missing or belongs to
 * another tenant. Both cases share one error so callers cannot tell them apart.
 */
export class TenantAccessError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TenantAccessError";
  }
}

export interface DemoFixtures {
  acmeTenantId: TenantId;
  globexTenantId: TenantId;
  acmeCustomer: Customer;
  globexCustomer: Customer;
  acmeInvoice: Invoice;
}

export class ErpLedger {
  private readonly customers = new Map<string, Customer>();
  private readonly invoices = new Map<string, Invoice>();
  private nextId = 1;

  addCustomer(tenantId: TenantId, name: string): Customer {
    const customer: Customer = {
      id: this.allocateId("cust"),
      tenantId: requireTenantId(tenantId),
      name,
    };
    this.customers.set(customer.id, customer);
    return { ...customer };
  }

  listCustomers(tenantId: TenantId): Customer[] {
    const scopedTenantId = requireTenantId(tenantId);
    return [...this.customers.values()]
      .filter((customer) => customer.tenantId === scopedTenantId)
      .map((customer) => ({ ...customer }));
  }

  getCustomer(tenantId: TenantId, customerId: string): Customer {
    const scopedTenantId = requireTenantId(tenantId);
    const customer = this.customers.get(customerId);
    if (!customer || customer.tenantId !== scopedTenantId) {
      throw new TenantAccessError(
        `Customer ${customerId} is not visible to tenant ${scopedTenantId}.`,
      );
    }
    return { ...customer };
  }

  listInvoices(tenantId: TenantId): Invoice[] {
    const scopedTenantId = requireTenantId(tenantId);
    return [...this.invoices.values()]
      .filter((invoice) => invoice.tenantId === scopedTenantId)
      .map((invoice) => ({ ...invoice }));
  }

  createInvoice(tenantId: TenantId, input: CreateInvoiceInput): Invoice {
    const scopedTenantId = requireTenantId(tenantId);
    if (!Number.isInteger(input.amountCents) || input.amountCents <= 0) {
      throw new TenantAccessError("Invoice amount must be a positive integer number of cents.");
    }

    const customer = this.customers.get(input.customerId);
    if (!customer || customer.tenantId !== scopedTenantId) {
      throw new TenantAccessError(
        `Customer ${input.customerId} is not visible to tenant ${scopedTenantId}.`,
      );
    }

    const invoice: Invoice = {
      id: this.allocateId("inv"),
      tenantId: scopedTenantId,
      customerId: customer.id,
      amountCents: input.amountCents,
      currency: input.currency ?? "USD",
      status: "draft",
    };
    this.invoices.set(invoice.id, invoice);
    return { ...invoice };
  }

  private allocateId(prefix: string): string {
    const id = `${prefix}-${this.nextId}`;
    this.nextId += 1;
    return id;
  }
}

export function seedDemoLedger(): { ledger: ErpLedger; fixtures: DemoFixtures } {
  const ledger = new ErpLedger();
  const acmeCustomer = ledger.addCustomer("acme", "Acme Supplies");
  const globexCustomer = ledger.addCustomer("globex", "Globex Labs");
  const acmeInvoice = ledger.createInvoice("acme", {
    customerId: acmeCustomer.id,
    amountCents: 12_500,
    currency: "USD",
  });

  return {
    ledger,
    fixtures: {
      acmeTenantId: "acme",
      globexTenantId: "globex",
      acmeCustomer,
      globexCustomer,
      acmeInvoice,
    },
  };
}

function requireTenantId(tenantId: TenantId): TenantId {
  const trimmed = tenantId.trim();
  if (trimmed.length === 0) {
    throw new TenantAccessError("A tenant id is required.");
  }
  return trimmed;
}
