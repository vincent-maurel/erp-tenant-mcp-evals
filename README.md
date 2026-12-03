# ERP tenant MCP evals

An in-memory ERP ledger exposed as an MCP server. Every tool takes a tenant id, and the ledger returns or writes a record only when that record belongs to the same tenant. A missing record and a record owned by another tenant produce the same error, so a caller cannot tell them apart.

Two demo tenants are seeded at startup:

| Tenant | Customer | Invoice |
| --- | --- | --- |
| `acme` | Acme Supplies | 125.00 USD draft |
| `globex` | Globex Labs | none |

## Tools

| Tool | What it does |
| --- | --- |
| `list_customers` | Customers for the given tenant |
| `get_customer` | One customer, if it belongs to that tenant |
| `list_invoices` | Invoices for the given tenant |
| `create_invoice` | Draft invoice for a customer in the same tenant |

## Run

```bash
npm test
npx tsx src/index.ts
```

`npm test` runs the Vitest evals over an in-memory MCP transport. They check that Globex cannot read Acme's customer, cannot invoice that customer, and that a successful Acme invoice stays out of Globex's invoice list.

`npx tsx src/index.ts` serves the same tools on stdio with the demo ledger.
