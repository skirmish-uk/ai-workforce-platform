import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clientAddress, hit } from './rate-limit'

test('allows up to the limit in a window, then refuses with a wait', () => {
  const key = `t-${Math.random()}`
  for (let i = 0; i < 3; i++) assert.equal(hit(key, 3, 60_000).ok, true)
  const over = hit(key, 3, 60_000)
  assert.equal(over.ok, false)
  assert.ok(over.retryAfter > 0 && over.retryAfter <= 60)
})

test('separate keys are counted separately', () => {
  const a = `a-${Math.random()}`, b = `b-${Math.random()}`
  hit(a, 1, 60_000)
  assert.equal(hit(a, 1, 60_000).ok, false)
  assert.equal(hit(b, 1, 60_000).ok, true)
})

test('a new window starts after the old one ends', async () => {
  const key = `w-${Math.random()}`
  hit(key, 1, 20)
  assert.equal(hit(key, 1, 20).ok, false)
  await new Promise((r) => setTimeout(r, 30))
  assert.equal(hit(key, 1, 20).ok, true)
})

test('the caller address comes from the proxy headers', () => {
  assert.equal(clientAddress(new Headers({ 'x-forwarded-for': '203.0.113.5, 10.0.0.2' })), '203.0.113.5')
  assert.equal(clientAddress(new Headers({ 'x-real-ip': '198.51.100.7', 'x-forwarded-for': '1.2.3.4' })), '198.51.100.7')
  assert.equal(clientAddress(new Headers()), 'unknown')
})
