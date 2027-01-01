import { describe, expect, it } from 'vitest';
import {
  apiCallPattern,
  apiToolArgs,
  fieldTree,
  onlyReads,
  pathNames,
  placeKeys,
  type ApiTool,
} from '../src';
import { validateApiTool, validateBundle } from '../src/validate';

const cancel: ApiTool = {
  name: 'cancel_order',
  title: 'Cancel an order',
  description: 'Cancels an order that has not shipped. Take the id from find_orders.',
  intent: 'cancel.order',
  api: 'shop',
  call: 'POST /orders/:id/cancel',
  values: [
    { to: 'path.id', arg: 'order_id', label: 'Order', schema: { type: 'string', maxLength: 40 } },
    { to: 'body.source', fixed: 'chat' },
    { to: 'body.contact.phone', variable: 'phone', optional: true },
  ],
  returns: [{ at: 'order.status' }, { at: 'order.refunds[].amount' }],
};
const codes = (tool: unknown) => {
  const result = validateApiTool(tool);
  return result.ok ? [] : result.errors.map(({ path, code }) => `${path} ${code}`);
};
const withValue = (value: object, call = cancel.call) => ({
  ...cancel,
  call,
  values: [...cancel.values, value],
});

describe('a call a developer allows', () => {
  it.each(['GET /orders', 'GET /orders/:id', 'DELETE /v1.2/me/', 'POST /', 'PUT /a/:b_c/d-e'])(
    'is %s',
    (call) => expect(apiCallPattern.test(call)).toBe(true),
  );
  it.each([
    'get /orders',
    'GET orders',
    'GET https://other.example/orders',
    'GET /orders?all=1',
    'GET /orders/*',
    'GET /o:id',
    'TRACE /orders',
    'GET /a b',
    'GET //other.example',
  ])('is not %s', (call) => expect(apiCallPattern.test(call)).toBe(false));

  it('says what varies, and whether it only reads', () => {
    expect(pathNames('PUT /users/:user/orders/:id')).toEqual(['user', 'id']);
    expect([onlyReads('GET /orders'), onlyReads('POST /search')]).toEqual([true, false]);
  });
});

describe('an API tool', () => {
  it('is valid as a product team builds it', () => {
    expect(validateApiTool(cancel)).toEqual({ ok: true, tool: cancel });
  });

  it('asks a model only for what a model gives', () => {
    expect(apiToolArgs(cancel)).toEqual({
      type: 'object',
      properties: { order_id: { type: 'string', maxLength: 40, description: 'Order' } },
      required: ['order_id'],
      additionalProperties: false,
    });
  });

  it.each([
    ['a value with no source', withValue({ to: 'body.a' }), '$.values[3] invalid_value'],
    [
      'a value with two sources',
      withValue({ to: 'body.a', fixed: 1, variable: 'phone' }),
      '$.values[3] invalid_value',
    ],
    [
      'two values for one place',
      withValue({ to: 'body.source', fixed: 'b' }),
      '$.values[3].to duplicate',
    ],
    [
      'two arguments with one name',
      withValue({ to: 'body.a', arg: 'order_id', schema: { type: 'string' } }),
      '$.values[3].arg duplicate',
    ],
    [
      'an argument of no type',
      withValue({ to: 'body.a', arg: 'a' }),
      '$.values[3].schema missing_field',
    ],
    [
      'a path the call does not have',
      withValue({ to: 'path.user', fixed: 'me' }),
      '$.values[3].to unknown_reference',
    ],
    [
      'one value over others',
      withValue({ to: 'body.contact', fixed: 'x' }),
      '$.values[3].to invalid_value',
    ],
    [
      'a way into the prototype',
      withValue({ to: 'body.__proto__.a', fixed: 1 }),
      '$.values[3].to invalid_value',
    ],
    ['a body on a GET', { ...cancel, call: 'GET /orders/:id' }, '$.values[1].to invalid_value'],
    ['a path with nothing in it', { ...cancel, values: [] }, '$.values missing_field'],
    [
      'a field twice',
      { ...cancel, returns: [{ at: 'a' }, { at: 'a' }] },
      '$.returns[1].at duplicate',
    ],
    ['the name of a status tool', { ...cancel, name: 'cancel_status' }, '$.name invalid_value'],
    ['another address', { ...cancel, call: 'GET https://a.example/' }, '$.call invalid_value'],
    ['a header', { ...cancel, headers: {} }, '$ unknown_field'],
    ['no description', { ...cancel, description: undefined }, '$.description missing_field'],
  ])('can not have %s', (_, tool, problem) => {
    expect(codes(tool)).toContain(problem);
  });
});

describe('places', () => {
  it('lead to fields and into lists', () => {
    expect(placeKeys('items[0].sku')).toEqual(['items', 0, 'sku']);
  });

  it('of an answer make one tree', () => {
    const tree = fieldTree([{ at: 'orders[].id' }, { at: 'orders[].at' }, { at: 'total' }]);
    expect(JSON.parse(JSON.stringify(tree))).toEqual({
      orders: { '[]': { id: { at: 'orders[].id' }, at: { at: 'orders[].at' } } },
      total: { at: 'total' },
    });
    expect(JSON.parse(JSON.stringify(fieldTree([{ at: '[].id' }])))).toEqual({
      '[]': { id: { at: '[].id' } },
    });
  });
});

describe('a site bundle with API tools', () => {
  const bundle = {
    site: 'us1_abcdefghij0123456789',
    environment: 'production',
    version: 1,
    configHash: 'a'.repeat(64),
    publishedAt: '2027-01-01T00:00:00.000Z',
    journeys: [
      {
        id: 'book',
        intent: 'cancel.order',
        tool: { name: 'book_visit', description: 'Books a visit.' },
        goal: { start: { marker: 'start' }, done: { marker: 'done' } },
        steps: [{ click: 'go' }],
      },
    ],
    settings: { journeys: {} },
    killed: { site: false, journeys: [], apiTools: ['cancel_order'] },
    apiTools: [cancel],
  };
  it('is valid', () => {
    const result = validateBundle(bundle);
    expect(result.ok ? [] : result.errors).toEqual([]);
  });
  it('has each name once, journeys and their status tools included', () => {
    for (const name of ['book_visit', 'book_visit_status']) {
      const result = validateBundle({ ...bundle, apiTools: [{ ...cancel, name }] });
      expect(result.ok).toBe(false);
    }
    expect(validateBundle({ ...bundle, apiTools: [cancel, cancel] })).toMatchObject({
      errors: [{ path: '$.apiTools[1].name', code: 'duplicate' }],
    });
  });
  it('says where an API tool is wrong', () => {
    expect(validateBundle({ ...bundle, apiTools: [{ ...cancel, values: [] }] })).toMatchObject({
      errors: [{ path: '$.apiTools[0].values', code: 'missing_field' }],
    });
  });
});
