import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hostAllowed, rate } from '../src/server/middleware/security.mjs';

test('host allowlist limits Railway to the configured service and healthcheck', () => {
  const keys = [
    'JPF_ALLOWED_HOSTS',
    'RAILWAY_PUBLIC_DOMAIN',
    'RAILWAY_ENVIRONMENT',
    'RAILWAY_ENVIRONMENT_ID',
    'RAILWAY_PROJECT_ID'
  ];
  const prior = new Map(keys.map(key => [key, process.env[key]]));
  try {
    for (const key of keys) delete process.env[key];
    assert.equal(hostAllowed('127.0.0.1:3210'), true);
    assert.equal(hostAllowed('healthcheck.railway.app'), false);

    process.env.RAILWAY_PROJECT_ID = 'fixture';
    assert.equal(hostAllowed('healthcheck.railway.app'), true);
    assert.equal(hostAllowed('jpf-fixture.up.railway.app'), false);

    process.env.RAILWAY_PUBLIC_DOMAIN = 'JPF-fixture.up.railway.app';
    process.env.JPF_ALLOWED_HOSTS = 'foundation.example.invalid';
    assert.equal(hostAllowed('jpf-fixture.up.railway.app'), true);
    assert.equal(hostAllowed('foundation.example.invalid'), true);
    assert.equal(hostAllowed('another-service.up.railway.app'), false);
  } finally {
    for (const [key, value] of prior) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test('rate limiter uses first valid X-Forwarded-For IP only when JPF_TRUST_PROXY=1', () => {
  const prior = process.env.JPF_TRUST_PROXY;
  try {
    process.env.JPF_TRUST_PROXY = '1';
    const reqA = { headers: { 'x-forwarded-for': 'invalid-ip, 203.0.113.10, 10.0.0.1' }, socket: { remoteAddress: '127.0.0.1' } };
    const reqB = { headers: { 'x-forwarded-for': '203.0.113.11' }, socket: { remoteAddress: '127.0.0.1' } };
    rate(reqA, 'proxy-test', 1, 60_000);
    assert.throws(() => rate(reqA, 'proxy-test', 1, 60_000), { status: 429 });
    assert.doesNotThrow(() => rate(reqB, 'proxy-test', 1, 60_000));

    delete process.env.JPF_TRUST_PROXY;
    const reqC = { headers: { 'x-forwarded-for': '198.51.100.1' }, socket: { remoteAddress: '127.0.0.1' } };
    const reqD = { headers: { 'x-forwarded-for': '198.51.100.2' }, socket: { remoteAddress: '127.0.0.1' } };
    rate(reqC, 'no-proxy-test', 1, 60_000);
    assert.throws(() => rate(reqD, 'no-proxy-test', 1, 60_000), { status: 429 });
  } finally {
    if (prior === undefined) delete process.env.JPF_TRUST_PROXY;
    else process.env.JPF_TRUST_PROXY = prior;
  }
});
