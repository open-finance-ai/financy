import { join } from 'node:path'
import { describe, it, expect, afterEach } from 'vitest'
import { mockApi, seedToken } from './helpers/mock-api.js'
import { makeJwt } from './helpers/jwt.js'
import { testConfigDir } from './setup.js'
import { callTool, TOOLS } from '../src/mcp/tools.js'
import { INTEGRATION_TOOLS, LOCAL_TOOLS, callLocalTool } from '../src/mcp/integration-tools.js'
import {
  INTEGRATION_ID,
  DOCUMENT_ID,
  CUSTOMER_ID,
  PROPOSAL_ID,
  integration,
  document,
  freshness,
  receivables,
  proposal,
  upgradeRequired,
  CLEARING_ID,
  settlementSettled,
  ERP_ID,
  billOlder,
  ledgerIncome,
  salesOrder,
  inventoryItem,
  supplier,
  payables,
} from './fixtures/integrations.js'

let teardown: (() => Promise<void>) | undefined
afterEach(async () => {
  await teardown?.()
  teardown = undefined
})

function env(subdir?: string) {
  return {
    FINANCY_CLIENT_ID: 'cid',
    FINANCY_CLIENT_SECRET: 'secret',
    FINANCY_USER_ID: 'uid',
    FINANCY_CONFIG_DIR: subdir ? join(testConfigDir(), subdir) : testConfigDir(),
  }
}

function setup() {
  const { pool, close } = mockApi()
  teardown = close
  seedToken(pool)
  return pool
}

const BASE = '/integrations'
const DRAFT_TOOLS = ['draft_invoice', 'draft_invoice_receipt', 'draft_receipt', 'draft_credit_note']

describe('invoicing tool registry', () => {
  it('serves exactly these invoicing tools', () => {
    expect(INTEGRATION_TOOLS.map((t) => t.name).sort()).toEqual(
      [
        'list_integrations',
        'get_integration',
        'get_receivables',
        'list_invoicing_documents',
        'get_invoicing_document',
        'list_invoicing_customers',
        'get_invoicing_customer',
        'list_clearing_settlements',
        'get_payables',
        'list_suppliers',
        'list_bills',
        'list_ledger_balances',
        'list_orders',
        'list_inventory',
        'list_proposals',
        'get_proposal',
        ...DRAFT_TOOLS,
      ].sort(),
    )
  })

  it('keeps them out of the published TOOLS table, so importing hosts see no duplicate names', () => {
    const published = new Set(TOOLS.map((t) => t.name))
    for (const tool of INTEGRATION_TOOLS) expect(published.has(tool.name)).toBe(false)
    expect(TOOLS).toHaveLength(11)
  })

  it('the local server lists every published tool plus the invoicing tools, each name once', () => {
    const names = LOCAL_TOOLS.map((t) => t.name)
    expect(new Set(names).size).toBe(names.length)
    expect(names).toHaveLength(TOOLS.length + INTEGRATION_TOOLS.length)
  })

  it('the published callTool does not route invoicing tools', async () => {
    const result = await callTool('list_integrations', {}, { env: env() })

    expect(result).toMatchObject({ error: { code: 'UNKNOWN_TOOL' } })
  })

  it('every draft tool says nothing is issued until the user approves in Financy', () => {
    for (const name of DRAFT_TOOLS) {
      const tool = INTEGRATION_TOOLS.find((t) => t.name === name)!
      expect(tool.description).toMatch(/DRAFT/)
      expect(tool.description).toMatch(/approve/i)
      expect(tool.description).toMatch(/approvalUrl/)
    }
  })

  it('list_integrations names every supported invoicing, ERP and clearing system', () => {
    const tool = INTEGRATION_TOOLS.find((t) => t.name === 'list_integrations')!
    for (const system of ['Invoice4U', 'Morning', 'SUMIT', 'iCount', 'Priority', 'Rivhit', 'Pelecard', 'Cardcom', 'PayPlus', 'PayMe']) {
      expect(tool.description).toContain(system)
    }
  })

  it('gives every tool a description and an object input schema', () => {
    for (const tool of INTEGRATION_TOOLS) {
      expect(tool.description.length).toBeGreaterThan(20)
      expect(tool.inputSchema.type).toBe('object')
    }
  })

  it('returns NOT_CONFIGURED from every invoicing tool when unconfigured', async () => {
    const bareEnv = { FINANCY_CONFIG_DIR: testConfigDir() }
    for (const tool of INTEGRATION_TOOLS) {
      const result = await callLocalTool(tool.name, {}, { env: bareEnv })
      expect(result).toMatchObject({ error: { code: 'NOT_CONFIGURED' } })
    }
  })

  it('callLocalTool still routes the published tools', async () => {
    const pool = setup()
    pool.intercept({ path: '/v2/connections', method: 'GET' }).reply(200, { items: [], nextPage: null, count: 0 })

    const result = await callLocalTool('list_connections', {}, { env: env() })

    expect(result).toEqual({ data: [], count: 0, nextPage: null })
  })

  it('every draft tool exposes an optional idempotencyKey string argument with reuse guidance', () => {
    for (const name of DRAFT_TOOLS) {
      const tool = INTEGRATION_TOOLS.find((t) => t.name === name)!
      const prop = tool.inputSchema.properties.idempotencyKey as { type?: string; description?: string } | undefined
      expect(prop).toMatchObject({ type: 'string' })
      expect(prop?.description).toMatch(/IDEMPOTENCY_KEY_REUSED/)
      expect(tool.inputSchema.required ?? []).not.toContain('idempotencyKey')
    }
  })
})

describe('invoicing read tools', () => {
  it('list_integrations returns the CLI list envelope', async () => {
    const pool = setup()
    pool.intercept({ path: `${BASE}/`, method: 'GET' }).reply(200, { items: [integration] })

    const result = await callLocalTool('list_integrations', {}, { env: env() })

    expect(result).toEqual({ data: [integration], count: 1, nextPage: null })
  })

  it('get_integration requires integrationId', async () => {
    setup()

    const result = await callLocalTool('get_integration', {}, { env: env() })

    expect(result).toMatchObject({ error: { code: 'MISSING_ARGUMENT' } })
  })

  it('get_receivables maps integrationIds and format to the query', async () => {
    const pool = setup()
    let seen = ''
    pool.intercept({ path: (p) => p.startsWith(`${BASE}/receivables`), method: 'GET' }).reply((opts) => {
      seen = opts.path
      return { statusCode: 200, data: JSON.stringify(receivables) }
    })

    const result = await callLocalTool(
      'get_receivables',
      { integrationIds: [INTEGRATION_ID], format: 'detailed', asOf: '2026-10-01' },
      { env: env() },
    )

    const q = new URLSearchParams(seen.split('?')[1])
    expect(q.get('integrationIds')).toBe(INTEGRATION_ID)
    expect(q.get('format')).toBe('detailed')
    expect(q.get('asOf')).toBe('2026-10-01')
    expect(result).toEqual({ data: receivables })
  })

  it('get_receivables surfaces UPGRADE_REQUIRED as a structured error', async () => {
    const pool = setup()
    pool.intercept({ path: (p) => p.startsWith(`${BASE}/receivables`), method: 'GET' }).reply(403, upgradeRequired)

    const result = await callLocalTool('get_receivables', {}, { env: env() })

    expect(result).toMatchObject({
      error: { code: 'UPGRADE_REQUIRED', userActionRequired: true, action: { kind: 'upgrade' } },
    })
  })

  it('list_invoicing_documents maps its filters and pages with the cursor', async () => {
    const pool = setup()
    let seen = ''
    pool
      .intercept({ path: (p) => p.startsWith(`${BASE}/${INTEGRATION_ID}/documents`), method: 'GET' })
      .reply((opts) => {
        seen = opts.path
        return { statusCode: 200, data: JSON.stringify({ items: [document], nextCursor: 'CUR2', freshness }) }
      })

    const result = await callLocalTool(
      'list_invoicing_documents',
      { integrationId: INTEGRATION_ID, status: 'open', counterpartyId: CUSTOMER_ID, receivableOnly: true, limit: 5, cursor: 'CUR1' },
      { env: env() },
    )

    const q = new URLSearchParams(seen.split('?')[1])
    expect(q.get('status')).toBe('open')
    expect(q.get('counterpartyId')).toBe(CUSTOMER_ID)
    expect(q.get('receivableOnly')).toBe('true')
    expect(q.get('limit')).toBe('5')
    expect(q.get('cursor')).toBe('CUR1')
    expect(result).toEqual({ data: [document], count: 1, nextPage: 'CUR2', freshness })
  })

  it('get_invoicing_document returns the document and its freshness', async () => {
    const pool = setup()
    pool
      .intercept({ path: `${BASE}/${INTEGRATION_ID}/documents/${DOCUMENT_ID}`, method: 'GET' })
      .reply(200, { document, freshness, meta: {} })

    const result = await callLocalTool(
      'get_invoicing_document',
      { integrationId: INTEGRATION_ID, documentId: DOCUMENT_ID },
      { env: env() },
    )

    expect(result).toEqual({ data: document, freshness })
  })

  it('list_invoicing_customers sends q', async () => {
    const pool = setup()
    let seen = ''
    pool
      .intercept({ path: (p) => p.startsWith(`${BASE}/${INTEGRATION_ID}/customers`), method: 'GET' })
      .reply((opts) => {
        seen = opts.path
        return { statusCode: 200, data: JSON.stringify({ items: [], nextCursor: null, freshness }) }
      })

    await callLocalTool('list_invoicing_customers', { integrationId: INTEGRATION_ID, q: 'סטודיו' }, { env: env() })

    expect(new URLSearchParams(seen.split('?')[1]).get('q')).toBe('סטודיו')
  })

  it('list_clearing_settlements maps its filters and hides the merchant number', async () => {
    const pool = setup()
    let seen = ''
    pool
      .intercept({ path: (p) => p.startsWith(`${BASE}/${CLEARING_ID}/settlements`), method: 'GET' })
      .reply((opts) => {
        seen = opts.path
        return { statusCode: 200, data: JSON.stringify({ items: [settlementSettled], nextCursor: null, freshness }) }
      })

    const result = (await callLocalTool(
      'list_clearing_settlements',
      { integrationId: CLEARING_ID, status: 'expected', paymentFrom: '2026-10-01', paymentTo: '2026-10-31', limit: 10 },
      { env: env() },
    )) as { data: Record<string, unknown>[]; freshness: unknown }

    const q = new URLSearchParams(seen.split('?')[1])
    expect(q.get('status')).toBe('expected')
    expect(q.get('paymentFrom')).toBe('2026-10-01')
    expect(q.get('paymentTo')).toBe('2026-10-31')
    expect(q.get('limit')).toBe('10')
    expect(result.data[0]).not.toHaveProperty('branch')
    expect(result.data[0]).not.toHaveProperty('providerId')
    expect(result.data[0]).toMatchObject({ id: settlementSettled.id, payoutAccount: '1234', amounts: settlementSettled.amounts })
    expect(result.freshness).toEqual(freshness)
  })

  it('get_payables maps asOf, format and supplierLimit onto the per-integration route', async () => {
    const pool = setup()
    let seen = ''
    pool
      .intercept({ path: (p) => p.startsWith(`${BASE}/${ERP_ID}/payables`), method: 'GET' })
      .reply((opts) => {
        seen = opts.path
        return { statusCode: 200, data: JSON.stringify(payables) }
      })

    const result = (await callLocalTool(
      'get_payables',
      { integrationId: ERP_ID, asOf: '2026-10-29', format: 'detailed', supplierLimit: 5 },
      { env: env() },
    )) as { data: unknown }

    const q = new URLSearchParams(seen.split('?')[1])
    expect(q.get('asOf')).toBe('2026-10-29')
    expect(q.get('format')).toBe('detailed')
    expect(q.get('supplierLimit')).toBe('5')
    expect(result.data).toEqual(payables)
  })

  const erpLists: Array<[string, string, Record<string, unknown>, Record<string, string>, unknown]> = [
    ['list_suppliers', 'suppliers', { q: 'Test', limit: 10 }, { q: 'Test', limit: '10' }, supplier],
    [
      'list_bills',
      'bills',
      { status: 'open', issuedFrom: '2026-09-01', issuedTo: '2026-10-31', openOnly: true },
      { status: 'open', issuedFrom: '2026-09-01', issuedTo: '2026-10-31', openOnly: 'true' },
      billOlder,
    ],
    [
      'list_ledger_balances',
      'ledger',
      { periodFrom: '2026-01', periodTo: '2026-09', kind: 'income', accountCode: '4000' },
      { periodFrom: '2026-01', periodTo: '2026-09', kind: 'income', accountCode: '4000' },
      ledgerIncome,
    ],
    [
      'list_orders',
      'orders',
      { side: 'purchase', status: 'open', orderedFrom: '2026-10-01', orderedTo: '2026-10-31' },
      { side: 'purchase', status: 'open', orderedFrom: '2026-10-01', orderedTo: '2026-10-31' },
      salesOrder,
    ],
    ['list_inventory', 'inventory', { q: 'P-1', inStockOnly: true }, { q: 'P-1', inStockOnly: 'true' }, inventoryItem],
  ]

  for (const [tool, route, args, expected, item] of erpLists) {
    it(`${tool} maps its arguments onto /{integrationId}/${route}`, async () => {
      const pool = setup()
      let seen = ''
      pool
        .intercept({ path: (p) => p.startsWith(`${BASE}/${ERP_ID}/${route}`), method: 'GET' })
        .reply((opts) => {
          seen = opts.path
          return { statusCode: 200, data: JSON.stringify({ items: [item], nextCursor: null, freshness }) }
        })

      const result = (await callLocalTool(tool, { integrationId: ERP_ID, ...args }, { env: env() })) as {
        data: unknown[]
        freshness: unknown
      }

      const q = new URLSearchParams(seen.split('?')[1])
      for (const [key, value] of Object.entries(expected)) expect(q.get(key)).toBe(value)
      // The supplier's tax id never reaches the model; everything else passes through.
      expect(result.data[0]).not.toHaveProperty('businessTaxId')
      expect(result.data).toEqual([{ ...(item as object), businessTaxId: undefined }])
      expect(result.freshness).toEqual(freshness)
    })
  }

  it('every ERP tool requires integrationId', async () => {
    for (const tool of ['get_payables', 'list_suppliers', 'list_bills', 'list_ledger_balances', 'list_orders', 'list_inventory']) {
      const def = INTEGRATION_TOOLS.find((t) => t.name === tool)!
      expect(def.inputSchema.required).toContain('integrationId')
    }
  })

  it('get_proposal returns the draft with its approval link', async () => {
    const pool = setup()
    pool.intercept({ path: `${BASE}/proposals/${PROPOSAL_ID}`, method: 'GET' }).reply(200, { proposal })

    const result = await callLocalTool('get_proposal', { proposalId: PROPOSAL_ID }, { env: env() })

    expect(result).toEqual({ data: proposal })
  })
})

describe('invoicing draft tools', () => {
  function capturePost(
    pool: ReturnType<typeof setup>,
    opts: { headers?: Record<string, string>; proposalBody?: Record<string, unknown> } = {},
  ) {
    const seen: { body?: unknown; headers?: Record<string, string> } = {}
    pool.intercept({ path: `${BASE}/${INTEGRATION_ID}/proposals`, method: 'POST' }).reply((req) => {
      seen.body = JSON.parse(req.body as string)
      seen.headers = req.headers as Record<string, string>
      return {
        statusCode: 201,
        data: JSON.stringify({ proposal: opts.proposalBody ?? proposal }),
        ...(opts.headers ? { responseOptions: { headers: opts.headers } } : {}),
      }
    })
    return seen
  }

  it('draft_invoice posts a create_tax_invoice proposal and returns the draft', async () => {
    const pool = setup()
    const seen = capturePost(pool)
    const lines = [{ description: 'עיצוב לוגו', quantity: 1, unitPriceMinor: 234000 }]

    const result = await callLocalTool(
      'draft_invoice',
      { integrationId: INTEGRATION_ID, counterpartyId: CUSTOMER_ID, lines, pricesIncludeVat: true, recipients: ['test@example.com'] },
      { env: env() },
    )

    expect(seen.body).toEqual({
      action: 'create_tax_invoice',
      items: [{ counterpartyId: CUSTOMER_ID, lines, pricesIncludeVat: true, recipients: ['test@example.com'] }],
    })
    expect(result).toEqual({ data: proposal, replayed: false })
  })

  it('draft_receipt nests the payment fields', async () => {
    const pool = setup()
    const seen = capturePost(pool)

    await callLocalTool(
      'draft_receipt',
      { integrationId: INTEGRATION_ID, targetDocumentId: DOCUMENT_ID, paymentMethod: 'bank_transfer', paymentDate: '2026-10-11' },
      { env: env() },
    )

    expect(seen.body).toEqual({
      action: 'create_receipt',
      items: [{ targetDocumentId: DOCUMENT_ID, payment: { method: 'bank_transfer', date: '2026-10-11' } }],
    })
  })

  it('draft_invoice_receipt carries both the invoice and the payment', async () => {
    const pool = setup()
    const seen = capturePost(pool)
    const lines = [{ description: 'ייעוץ', quantity: 2, unitPriceMinor: 117000 }]

    await callLocalTool(
      'draft_invoice_receipt',
      {
        integrationId: INTEGRATION_ID,
        counterpartyId: CUSTOMER_ID,
        lines,
        pricesIncludeVat: true,
        paymentMethod: 'card',
        paymentDate: '2026-10-11',
        paymentReference: 'ref-1',
      },
      { env: env() },
    )

    expect(seen.body).toEqual({
      action: 'create_invoice_receipt',
      items: [
        {
          counterpartyId: CUSTOMER_ID,
          lines,
          pricesIncludeVat: true,
          payment: { method: 'card', date: '2026-10-11', reference: 'ref-1' },
        },
      ],
    })
  })

  it('draft_credit_note copies the shared recipients onto every item', async () => {
    const pool = setup()
    const seen = capturePost(pool)

    await callLocalTool(
      'draft_credit_note',
      { integrationId: INTEGRATION_ID, recipients: ['test@example.com'], items: [{ targetDocumentId: DOCUMENT_ID, amountMinor: 50000 }] },
      { env: env() },
    )

    expect(seen.body).toEqual({
      action: 'create_credit_note',
      items: [{ targetDocumentId: DOCUMENT_ID, amountMinor: 50000, recipients: ['test@example.com'] }],
    })
  })

  it('a draft tool without integrationId is refused before any request', async () => {
    setup()

    const result = await callLocalTool('draft_invoice', { counterpartyId: CUSTOMER_ID }, { env: env() })

    expect(result).toMatchObject({ error: { code: 'MISSING_ARGUMENT' } })
  })

  it('forwards caller-supplied idempotencyKey on every draft tool without leaking it into the body', async () => {
    const lines = [{ description: 'עיצוב לוגו', quantity: 1, unitPriceMinor: 234000 }]
    const cases: Array<{ name: string; args: Record<string, unknown>; key: string }> = [
      {
        name: 'draft_invoice',
        key: 'idem-invoice-1',
        args: { integrationId: INTEGRATION_ID, counterpartyId: CUSTOMER_ID, lines, pricesIncludeVat: true },
      },
      {
        name: 'draft_invoice_receipt',
        key: 'idem-inv-rec-2',
        args: {
          integrationId: INTEGRATION_ID,
          counterpartyId: CUSTOMER_ID,
          lines,
          pricesIncludeVat: true,
          paymentMethod: 'card',
          paymentDate: '2026-10-11',
        },
      },
      {
        name: 'draft_receipt',
        key: 'idem-receipt-3',
        args: {
          integrationId: INTEGRATION_ID,
          targetDocumentId: DOCUMENT_ID,
          paymentMethod: 'bank_transfer',
          paymentDate: '2026-10-11',
        },
      },
      {
        name: 'draft_credit_note',
        key: 'idem-credit-4',
        args: {
          integrationId: INTEGRATION_ID,
          items: [{ targetDocumentId: DOCUMENT_ID, amountMinor: 50000 }],
        },
      },
    ]

    for (const c of cases) {
      const pool = setup()
      const seen = capturePost(pool)

      const result = await callLocalTool(c.name, { ...c.args, idempotencyKey: c.key }, { env: env(c.name) })

      expect(seen.headers?.['idempotency-key']).toBe(c.key)
      expect(JSON.stringify(seen.body)).not.toContain('idempotencyKey')
      expect(JSON.stringify(seen.body)).not.toContain(c.key)
      expect(result).toEqual({ data: proposal, replayed: false, idempotencyKey: c.key })
      await teardown?.()
      teardown = undefined
    }
  })

  it('reports replayed: true with the idempotencyKey and keeps redacting sensitive fields', async () => {
    const pool = setup()
    const seen = capturePost(pool, {
      headers: { 'idempotent-replayed': 'true' },
      proposalBody: { ...proposal, userId: 'person@example.com', orgId: 'org_1', businessTaxId: '500000000' },
    })
    const lines = [{ description: 'עיצוב לוגו', quantity: 1, unitPriceMinor: 234000 }]

    const result = await callLocalTool(
      'draft_invoice',
      { integrationId: INTEGRATION_ID, counterpartyId: CUSTOMER_ID, lines, pricesIncludeVat: true, idempotencyKey: 'order-17' },
      { env: env() },
    )

    expect(seen.headers?.['idempotency-key']).toBe('order-17')
    expect(result).toEqual({ data: proposal, replayed: true, idempotencyKey: 'order-17' })
  })

  it('accepts boundary printable ASCII keys (single-char and interior space) and omits header for null or undefined', async () => {
    const lines = [{ description: 'עיצוב לוגו', quantity: 1, unitPriceMinor: 234000 }]

    for (const valid of ['k', 'order 17']) {
      const pool = setup()
      const seen = capturePost(pool)

      const result = await callLocalTool(
        'draft_invoice',
        { integrationId: INTEGRATION_ID, counterpartyId: CUSTOMER_ID, lines, pricesIncludeVat: true, idempotencyKey: valid },
        { env: env(`valid-${valid.replace(/\s+/g, '_')}`) },
      )

      expect(seen.headers?.['idempotency-key'], valid).toBe(valid)
      expect(result, valid).toEqual({ data: proposal, replayed: false, idempotencyKey: valid })
      await teardown?.()
      teardown = undefined
    }

    for (const omitted of [null, undefined]) {
      const pool = setup()
      const seen = capturePost(pool)

      const result = await callLocalTool(
        'draft_invoice',
        { integrationId: INTEGRATION_ID, counterpartyId: CUSTOMER_ID, lines, pricesIncludeVat: true, idempotencyKey: omitted },
        { env: env(`omitted-${String(omitted)}`) },
      )

      expect(seen.headers?.['idempotency-key'], String(omitted)).toBeUndefined()
      expect(result, String(omitted)).toEqual({ data: proposal, replayed: false })
      await teardown?.()
      teardown = undefined
    }
  })

  it('rejects empty, untrimmed, control, non-ASCII and non-string idempotencyKey values before any request', async () => {
    const { close } = mockApi()
    teardown = close
    const lines = [{ description: 'עיצוב לוגו', quantity: 1, unitPriceMinor: 234000 }]
    const invalidKeys: unknown[] = [
      '',
      '   ',
      ' order-17',
      'order-17 ',
      '\torder-17',
      'order-17\t',
      'order\t17',
      'order-17\r\nX-Injected: 1',
      'order-17\n',
      'order\r17',
      'order\u000017',
      'order\u000717',
      'order\u007f17',
      'café-1',
      'חשבונית-1',
      123,
      true,
      {},
    ]

    for (const bad of invalidKeys) {
      const result = await callLocalTool(
        'draft_invoice',
        { integrationId: INTEGRATION_ID, counterpartyId: CUSTOMER_ID, lines, pricesIncludeVat: true, idempotencyKey: bad },
        { env: env() },
      )
      expect(result, `key ${JSON.stringify(bad)}`).toMatchObject({ error: { code: 'INVALID_ARGUMENT' } })
    }
  })

  it('preserves the exact idempotency-key header across 401 and INSUFFICIENT_SCOPE token re-mint retries', async () => {
    const lines = [{ description: 'עיצוב לוגו', quantity: 1, unitPriceMinor: 234000 }]
    const retryCases: Array<{ label: string; statusCode: number; body: unknown; key: string }> = [
      { label: '401', statusCode: 401, body: { message: 'Unauthorized' }, key: 'retry-401-key' },
      {
        label: 'INSUFFICIENT_SCOPE',
        statusCode: 403,
        body: { type: 'INSUFFICIENT_SCOPE', message: 'Stale scope.', retryable: false, userActionRequired: true, requestId: 'r' },
        key: 'retry-scope-key',
      },
    ]

    for (const c of retryCases) {
      const { pool, close } = mockApi()
      teardown = close
      let mints = 0
      pool
        .intercept({ path: '/oauth/token', method: 'POST' })
        .reply(() => {
          mints++
          return {
            statusCode: 200,
            data: JSON.stringify({ accessToken: makeJwt({ exp: Math.floor(Date.parse('2099-01-01') / 1000), n: mints }) }),
          }
        })
        .times(2)

      const seenKeys: Array<string | undefined> = []
      pool
        .intercept({ path: `${BASE}/${INTEGRATION_ID}/proposals`, method: 'POST' })
        .reply((opts) => {
          seenKeys.push((opts.headers as Record<string, string>)['idempotency-key'])
          return seenKeys.length === 1
            ? { statusCode: c.statusCode, data: JSON.stringify(c.body) }
            : { statusCode: 201, data: JSON.stringify({ proposal }) }
        })
        .times(2)

      const result = await callLocalTool(
        'draft_invoice',
        { integrationId: INTEGRATION_ID, counterpartyId: CUSTOMER_ID, lines, pricesIncludeVat: true, idempotencyKey: c.key },
        { env: env(c.label) },
      )

      expect(mints, c.label).toBe(2)
      expect(seenKeys, c.label).toEqual([c.key, c.key])
      expect(result, c.label).toEqual({ data: proposal, replayed: false, idempotencyKey: c.key })
      await teardown?.()
      teardown = undefined
    }
  })

  it('surfaces 409 IDEMPOTENCY_KEY_REUSED cleanly through callLocalTool', async () => {
    const pool = setup()
    const lines = [{ description: 'עיצוב לוגו', quantity: 1, unitPriceMinor: 234000 }]
    let seenKey: string | undefined
    pool.intercept({ path: `${BASE}/${INTEGRATION_ID}/proposals`, method: 'POST' }).reply((opts) => {
      seenKey = (opts.headers as Record<string, string>)['idempotency-key']
      return {
        statusCode: 409,
        data: JSON.stringify({
          type: 'IDEMPOTENCY_KEY_REUSED',
          message: 'That key was used for another request.',
          retryable: false,
          userActionRequired: false,
          requestId: 'req_409',
        }),
      }
    })

    const result = await callLocalTool(
      'draft_invoice',
      { integrationId: INTEGRATION_ID, counterpartyId: CUSTOMER_ID, lines, pricesIncludeVat: true, idempotencyKey: 'order-17' },
      { env: env() },
    )

    expect(seenKey).toBe('order-17')
    expect(result).toEqual({
      error: {
        code: 'IDEMPOTENCY_KEY_REUSED',
        message: 'That key was used for another request.',
        retryable: false,
        userActionRequired: false,
        requestId: 'req_409',
      },
    })
  })
})
